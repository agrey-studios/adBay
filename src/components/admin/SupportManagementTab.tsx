import React, { useState } from 'react';
import { HelpCircle, Star } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { Review, SellerReview, Suborder, SupportTicket } from '../../types/marketplace';
import { formatKES } from '../../utils/format';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import type { AdminAuditFn } from './UsersManagementTab';

interface SupportManagementTabProps {
  tickets: SupportTicket[];
  reviews: Review[];
  sellerReviews?: SellerReview[];
  suborders: Suborder[];
  canManage: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function SupportManagementTab({
  tickets,
  reviews,
  sellerReviews = [],
  suborders,
  canManage,
  logAudit,
  showToast,
}: SupportManagementTabProps) {
  const { confirmAction } = useConfirmAction();
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'in_progress' | 'resolved'>('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketReply, setTicketReply] = useState<Record<string, string>>({});
  const [orderSearch, setOrderSearch] = useState('');
  const [reviewSearch, setReviewSearch] = useState('');
  const [reviewStatusFilter, setReviewStatusFilter] = useState<'all' | 'published' | 'hidden' | 'reported'>('all');

  const visibleTickets = tickets.filter((t) => {
    if (ticketFilter !== 'all' && t.status !== ticketFilter) return false;
    const q = ticketSearch.trim().toLowerCase();
    if (q && !`${t.subject} ${t.userName} ${t.message}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const matchingSubs = orderSearch.trim()
    ? suborders.filter((s) =>
        `${s.orderNumber} ${s.customerName} ${s.sellerName}`.toLowerCase().includes(orderSearch.trim().toLowerCase())
      )
    : [];
  const visibleReviews = reviews.filter((r) => {
    if (reviewStatusFilter === 'published' && r.status !== 'published') return false;
    if (reviewStatusFilter === 'hidden' && r.status !== 'hidden') return false;
    if (reviewStatusFilter === 'reported' && !r.reported) return false;
    const q = reviewSearch.trim().toLowerCase();
    if (q && !`${r.userName} ${r.comment} ${r.productId}`.toLowerCase().includes(q)) return false;
    return true;
  });
  const visibleSellerReviews = sellerReviews.filter((r) => {
    if (reviewStatusFilter === 'published' && r.status !== 'published') return false;
    if (reviewStatusFilter === 'hidden' && r.status !== 'hidden') return false;
    if (reviewStatusFilter === 'reported' && !r.reported) return false;
    const q = reviewSearch.trim().toLowerCase();
    if (q && !`${r.userName} ${r.sellerName || ''} ${r.comment} ${r.orderNumber || ''}`.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  return (
    <div className="space-y-4 text-[13px]">
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <HelpCircle className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Support Tickets ({visibleTickets.length})</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={ticketSearch}
              onChange={(e) => setTicketSearch(e.target.value)}
              placeholder="Search subject, customer..."
              className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] w-44"
            />
            <select
              value={ticketFilter}
              onChange={(e) => setTicketFilter(e.target.value as typeof ticketFilter)}
              className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
            >
              <option value="all">All Statuses</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
            </select>
          </div>
        </div>

        {visibleTickets.length === 0 ? (
          <p className="text-slate-600 dark:text-[#B3B3B3]">No support tickets in this view.</p>
        ) : (
          <div className="space-y-2.5">
            {visibleTickets.map((t) => (
              <div key={t.id} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[6px] p-3 space-y-2">
                <div className="flex justify-between gap-2">
                  <strong className="text-slate-900 dark:text-white">{t.subject} — {t.userName}</strong>
                  <span className="uppercase text-[#15803D] dark:text-[#1DB954] font-semibold text-[11.5px]">{t.status.replace('_', ' ')}</span>
                </div>
                <p className="text-slate-600 dark:text-[#B3B3B3]">{t.message}</p>
                {t.adminReply && (
                  <p className="text-[12px] text-[#15803D] dark:text-[#1DB954] bg-emerald-50 dark:bg-[#1DB954]/10 p-2 rounded">Last reply: {t.adminReply}</p>
                )}
                {canManage && (
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={ticketReply[t.id] || ''}
                      onChange={(e) => setTicketReply((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      placeholder="Write support reply..."
                      className="flex-1 min-w-[200px] h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: 'Mark Ticket In Progress?',
                          message: `Reply and mark support ticket "${t.subject}" as In Progress?`,
                          confirmLabel: 'Mark In Progress',
                        });
                        if (!ok) return;
                        await updateDoc(doc(db, 'supportTickets', t.id), {
                          adminReply: ticketReply[t.id] || 'In progress with Bonlee support.',
                          status: 'in_progress',
                          updatedAt: serverTimestamp(),
                        });
                        await logAudit('ticket_in_progress', 'supportTickets', t.id, t.subject);
                        showToast('Ticket marked in progress');
                      }}
                      className="px-3 h-8 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                    >
                      In Progress
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: 'Resolve Support Ticket?',
                          message: `Reply and mark support ticket "${t.subject}" as Resolved?`,
                          confirmLabel: 'Resolve Ticket',
                        });
                        if (!ok) return;
                        await updateDoc(doc(db, 'supportTickets', t.id), {
                          adminReply: ticketReply[t.id] || 'Resolved by Bonlee support.',
                          status: 'resolved',
                          updatedAt: serverTimestamp(),
                        });
                        await logAudit('ticket_resolved', 'supportTickets', t.id, t.subject);
                        showToast('Ticket resolved');
                      }}
                      className="px-3 h-8 bg-[#1DB954] text-black font-bold rounded-[6px] text-[12px]"
                    >
                      Resolve
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Customer Care Order Lookup */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">Customer Care Order Lookup</h3>
        <input
          type="text"
          value={orderSearch}
          onChange={(e) => setOrderSearch(e.target.value)}
          placeholder="Search order number (ADB-...), customer name, or seller..."
          className="w-full h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373]"
        />
        {matchingSubs.length > 0 && (
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {matchingSubs.slice(0, 8).map((s) => (
              <div key={s.id} className="py-2 flex flex-wrap justify-between gap-2 text-[12.5px]">
                <span className="text-slate-900 dark:text-white">
                  <strong className="font-mono">{s.orderNumber}</strong> · {s.customerName} → {s.sellerName}
                </span>
                <span className="text-amber-600 dark:text-[#F59E0B] font-semibold">
                  {s.status} · {formatKES(s.subtotalKES)}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Review Moderation */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Star className="w-4 h-4 text-[#F59E0B]" />
            <span>Review Moderation ({visibleReviews.length})</span>
          </h3>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={reviewSearch}
              onChange={(e) => setReviewSearch(e.target.value)}
              placeholder="Search reviewer or text..."
              className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px] w-44"
            />
            <select
              value={reviewStatusFilter}
              onChange={(e) => setReviewStatusFilter(e.target.value as typeof reviewStatusFilter)}
              className="h-8 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12px]"
            >
              <option value="all">All Reviews</option>
              <option value="published">Published</option>
              <option value="hidden">Hidden</option>
              <option value="reported">Reported Only</option>
            </select>
          </div>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {visibleReviews.map((r) => (
            <div key={r.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  {r.userName} · <span className="text-amber-600 dark:text-[#F59E0B]">{r.rating}★</span>{' '}
                  {r.reported && <span className="text-red-600 dark:text-red-400">(Reported)</span>}
                </p>
                <p className="text-slate-600 dark:text-[#B3B3B3]">{r.comment}</p>
              </div>
              {canManage && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const nextStatus = r.status === 'published' ? 'hidden' : 'published';
                      const ok = await confirmAction({
                        title: nextStatus === 'hidden' ? 'Hide Product Review?' : 'Publish Product Review?',
                        message: `${nextStatus === 'hidden' ? 'Hide' : 'Publish'} review by ${r.userName}?`,
                        confirmLabel: nextStatus === 'hidden' ? 'Hide Review' : 'Publish Review',
                      });
                      if (!ok) return;
                      await updateDoc(doc(db, 'reviews', r.id), { status: nextStatus, updatedAt: serverTimestamp() });
                      showToast(`Review ${nextStatus}`);
                    }}
                    className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                  >
                    {r.status === 'published' ? 'Hide' : 'Publish'}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Delete Product Review?',
                        message: `Permanently delete review by ${r.userName}?`,
                        confirmLabel: 'Delete Review',
                        destructive: true,
                      });
                      if (!ok) return;
                      await deleteDoc(doc(db, 'reviews', r.id));
                      showToast('Review deleted', 'info');
                    }}
                    className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[12px]"
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Seller Review Moderation */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Star className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Seller Review Moderation ({visibleSellerReviews.length})</span>
          </h3>
        </div>
        {visibleSellerReviews.length === 0 ? (
          <p className="text-slate-600 dark:text-[#B3B3B3]">No seller reviews in this view.</p>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {visibleSellerReviews.map((sr) => (
              <div key={sr.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
                <div className="space-y-0.5">
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {sr.userName} → {sr.sellerName || sr.sellerId} ·{' '}
                    <span className="text-amber-600 dark:text-[#F59E0B]">{sr.rating}★</span>{' '}
                    {sr.reported && <span className="text-red-600 dark:text-red-400">(Reported)</span>}
                    {sr.status === 'hidden' && (
                      <span className="text-slate-500 dark:text-[#B3B3B3] ml-1">(Hidden)</span>
                    )}
                  </p>
                  <p className="text-slate-600 dark:text-[#B3B3B3]">{sr.comment}</p>
                  {sr.sellerReply && (
                    <p className="text-[12px] text-[#15803D] dark:text-[#1DB954]">
                      Seller reply: {sr.sellerReply}
                    </p>
                  )}
                </div>
                {canManage && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const nextStatus = sr.status === 'published' ? 'hidden' : 'published';
                        const ok = await confirmAction({
                          title: nextStatus === 'hidden' ? 'Hide Seller Review?' : 'Publish Seller Review?',
                          message: `${nextStatus === 'hidden' ? 'Hide' : 'Publish'} seller review from ${sr.userName}?`,
                          confirmLabel: nextStatus === 'hidden' ? 'Hide Review' : 'Publish Review',
                        });
                        if (!ok) return;
                        await updateDoc(doc(db, 'sellerReviews', sr.id), {
                          status: nextStatus,
                          updatedAt: serverTimestamp(),
                        });
                        await logAudit(
                          nextStatus === 'hidden' ? 'hide_seller_review' : 'publish_seller_review',
                          'sellerReviews',
                          sr.id,
                          `${sr.userName} -> ${sr.sellerName || sr.sellerId}`
                        );
                        showToast(`Seller review ${nextStatus}`);
                      }}
                      className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                    >
                      {sr.status === 'published' ? 'Hide' : 'Publish'}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: 'Delete Seller Review?',
                          message: `Permanently delete seller review from ${sr.userName}?`,
                          confirmLabel: 'Delete Review',
                          destructive: true,
                        });
                        if (!ok) return;
                        await deleteDoc(doc(db, 'sellerReviews', sr.id));
                        await logAudit(
                          'delete_seller_review',
                          'sellerReviews',
                          sr.id,
                          `${sr.userName} -> ${sr.sellerName || sr.sellerId}`
                        );
                        showToast('Seller review deleted', 'info');
                      }}
                      className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[12px]"
                    >
                      Delete
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
