import React, { useMemo, useState } from 'react';
import { Award, Clock, Edit2, ShieldCheck, Trash2, Users } from 'lucide-react';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  DocumentReviewStatus,
  Product,
  Seller,
  SellerAccountType,
  Store,
} from '../../types/marketplace';
import { slugify } from '../../utils/format';
import { maskEmail, maskNationalId, maskPhone } from '../../utils/privacy';
import { AccountBadges } from '../common/AccountBadges';
import { DocumentsGallery } from '../common/DocumentsGallery';
import type { AdminAuditFn } from './UsersManagementTab';

interface SellersApprovalTabProps {
  sellers: Seller[];
  stores: Store[];
  products: Product[];
  defaultCommissionRate: number;
  canEdit: boolean;
  canApprove: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function SellersApprovalTab({
  sellers,
  stores,
  products,
  defaultCommissionRate,
  canEdit,
  canApprove,
  canDelete,
  logAudit,
  showToast,
}: SellersApprovalTabProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | Seller['status']>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | SellerAccountType>('all');
  const [docFilter, setDocFilter] = useState<'all' | DocumentReviewStatus>('all');
  const [verifFilter, setVerifFilter] = useState<'all' | 'awaiting_verification' | 'verified'>('all');
  const [search, setSearch] = useState('');
  const [sellerRates, setSellerRates] = useState<Record<string, string>>({});
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [editingSeller, setEditingSeller] = useState<Seller | null>(null);
  const [editForm, setEditForm] = useState<{
    accountType: SellerAccountType;
    fullName: string;
    storeName: string;
    email: string;
    phone: string;
    location: string;
    description: string;
    commissionRate: string;
  }>({
    accountType: 'seller',
    fullName: '',
    storeName: '',
    email: '',
    phone: '',
    location: '',
    description: '',
    commissionRate: String(defaultCommissionRate),
  });

  const filteredSellers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sellers.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      const acct = s.accountType || 'seller';
      if (typeFilter !== 'all' && acct !== typeFilter) return false;
      const docSt = s.documentReviewStatus || 'none';
      if (docFilter !== 'all' && docSt !== docFilter) return false;
      if (verifFilter === 'awaiting_verification' && s.verificationStatus !== 'awaiting_verification') return false;
      if (verifFilter === 'verified' && !s.verified) return false;
      if (q) {
        const hay = `${s.storeName} ${s.fullName} ${s.location}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sellers, statusFilter, typeFilter, docFilter, verifFilter, search]);

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';
  const nestedInputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  const syncStoreFields = (
    batch: ReturnType<typeof writeBatch>,
    seller: Seller,
    patch: Record<string, unknown>
  ) => {
    const existingStore = stores.find((st) => st.id === seller.id);
    if (existingStore) {
      batch.update(doc(db, 'stores', seller.id), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(
        doc(db, 'stores', seller.id),
        {
          ownerId: seller.ownerId,
          accountType: seller.accountType || 'seller',
          storeName: seller.storeName,
          slug: seller.slug,
          description: seller.description,
          location: seller.location,
          status: seller.status,
          verified: Boolean(seller.verified),
          isOfficial: Boolean(seller.isOfficial),
          commissionRate: seller.commissionRate ?? defaultCommissionRate,
          ratingAvg: seller.ratingAvg ?? 5,
          totalSalesKES: seller.totalSalesKES ?? 0,
          isDemo: Boolean(seller.isDemo),
          ...patch,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  };

  const handleSellerDecision = async (seller: Seller, status: Seller['status']) => {
    if (!canApprove) {
      showToast('Permission denied', 'error');
      return;
    }
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'sellers', seller.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      syncStoreFields(batch, seller, { status });
      batch.set(collectionRefNotif(seller.ownerId), {
        userId: seller.ownerId,
        title: status === 'approved' ? 'Account Approved to Sell' : `Account Status: ${status.toUpperCase()}`,
        body:
          status === 'approved'
            ? `Your partner account "${seller.storeName}" is approved. You can now publish listings.`
            : `Your partner account "${seller.storeName}" status is now ${status}.`,
        type: 'seller',
        link: '/seller',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit(`seller_${status}`, 'sellers', seller.id, `${seller.storeName} -> ${status}`, seller.status, status);
      showToast(`${seller.storeName} marked ${status}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `sellers/${seller.id}`);
    }
  };

  const handleVerificationDecision = async (
    seller: Seller,
    verified: boolean,
    verificationStatus: 'verified' | 'rejected' | 'unsubmitted'
  ) => {
    if (!canApprove) {
      showToast('Permission denied', 'error');
      return;
    }
    const note = (reviewNotes[seller.id] || '').trim().slice(0, 280);
    try {
      const batch = writeBatch(db);
      const sellerUpdate: Record<string, unknown> = {
        verified,
        verificationStatus,
        updatedAt: serverTimestamp(),
      };
      if (note) sellerUpdate.verificationNote = note;
      batch.update(doc(db, 'sellers', seller.id), sellerUpdate);
      syncStoreFields(batch, seller, { verified });

      // Keep product sellerVerified flag in sync
      for (const p of products.filter((prod) => prod.sellerId === seller.id)) {
        batch.update(doc(db, 'products', p.id), {
          sellerVerified: verified,
          updatedAt: serverTimestamp(),
        });
      }

      batch.set(collectionRefNotif(seller.ownerId), {
        userId: seller.ownerId,
        title: verified ? 'Verification Approved' : 'Verification Update',
        body: verified
          ? `Congratulations! "${seller.storeName}" has earned the Verified badge.`
          : `Your verification status for "${seller.storeName}" is now ${verificationStatus}.${note ? ` Note: ${note}` : ''}`,
        type: 'seller',
        link: '/seller',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit(
        `seller_verification_${verificationStatus}`,
        'sellers',
        seller.id,
        `${seller.storeName} verification=${verificationStatus}`,
        String(seller.verified),
        String(verified)
      );
      showToast(`${seller.storeName} verification ${verificationStatus}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${seller.id}`);
    }
  };

  const handleDocumentReviewDecision = async (
    seller: Seller,
    reviewStatus: Extract<DocumentReviewStatus, 'approved' | 'rejected'>
  ) => {
    if (!canApprove) {
      showToast('Permission denied', 'error');
      return;
    }
    const note = (reviewNotes[seller.id] || '').trim().slice(0, 280);
    try {
      const batch = writeBatch(db);
      const updatePayload: Record<string, unknown> = {
        documentReviewStatus: reviewStatus,
        updatedAt: serverTimestamp(),
      };
      if (note) updatePayload.documentReviewNote = note;
      batch.update(doc(db, 'sellers', seller.id), updatePayload);
      batch.set(collectionRefNotif(seller.ownerId), {
        userId: seller.ownerId,
        title: `Official Documents ${reviewStatus === 'approved' ? 'Approved' : 'Needs Update'}`,
        body:
          reviewStatus === 'approved'
            ? `Your official documents for "${seller.storeName}" passed admin review.`
            : `Your official documents for "${seller.storeName}" were rejected.${note ? ` Reason: ${note}` : ''}`,
        type: 'seller',
        link: '/seller',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit(
        `seller_docs_${reviewStatus}`,
        'sellers',
        seller.id,
        `${seller.storeName} documents ${reviewStatus}`
      );
      showToast(`Documents ${reviewStatus} for ${seller.storeName}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${seller.id}`);
    }
  };

  const handleToggleOfficial = async (seller: Seller) => {
    if (!canApprove && !canEdit) {
      showToast('Permission denied', 'error');
      return;
    }
    const nextOfficial = !seller.isOfficial;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'sellers', seller.id), {
        isOfficial: nextOfficial,
        updatedAt: serverTimestamp(),
      });
      syncStoreFields(batch, seller, { isOfficial: nextOfficial });
      batch.set(collectionRefNotif(seller.ownerId), {
        userId: seller.ownerId,
        title: nextOfficial ? 'Official Badge Granted' : 'Official Badge Updated',
        body: nextOfficial
          ? `"${seller.storeName}" has been marked as an Official adBay partner.`
          : `The Official badge on "${seller.storeName}" was removed by admin.`,
        type: 'seller',
        link: '/seller',
        read: false,
        createdAt: serverTimestamp(),
      });
      await batch.commit();
      await logAudit(
        'seller_official_toggle',
        'sellers',
        seller.id,
        `${seller.storeName} isOfficial=${nextOfficial}`
      );
      showToast(`${seller.storeName} ${nextOfficial ? 'marked Official' : 'removed Official badge'}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${seller.id}`);
    }
  };

  const openEdit = (s: Seller) => {
    setEditingSeller(s);
    setEditForm({
      accountType: s.accountType || 'seller',
      fullName: s.fullName,
      storeName: s.storeName,
      email: s.email,
      phone: s.phone,
      location: s.location,
      description: s.description,
      commissionRate: String(s.commissionRate ?? defaultCommissionRate),
    });
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSeller || !canEdit) return;
    const rate = Number(editForm.commissionRate);
    const cleanSlug = slugify(editForm.storeName) || editingSeller.slug;
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'sellers', editingSeller.id), {
        accountType: editForm.accountType,
        fullName: editForm.fullName.trim(),
        storeName: editForm.storeName.trim(),
        slug: cleanSlug,
        email: editForm.email.trim(),
        phone: editForm.phone.trim(),
        location: editForm.location.trim(),
        description: editForm.description.trim(),
        commissionRate: Number.isFinite(rate) ? rate : defaultCommissionRate,
        updatedAt: serverTimestamp(),
      });
      syncStoreFields(batch, editingSeller, {
        accountType: editForm.accountType,
        storeName: editForm.storeName.trim(),
        slug: cleanSlug,
        location: editForm.location.trim(),
        description: editForm.description.trim(),
        commissionRate: Number.isFinite(rate) ? rate : defaultCommissionRate,
      });
      await batch.commit();
      await logAudit('seller_edited', 'sellers', editingSeller.id, `Updated details for ${editForm.storeName.trim()}`);
      showToast(`Saved changes to ${editForm.storeName.trim()}`);
      setEditingSeller(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `sellers/${editingSeller.id}`);
    }
  };

  const handleDeleteSeller = async (seller: Seller) => {
    if (!canDelete) return;
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'sellers', seller.id));
      if (stores.some((st) => st.id === seller.id)) {
        batch.delete(doc(db, 'stores', seller.id));
      }
      await batch.commit();
      await logAudit('seller_deleted', 'sellers', seller.id, `Deleted seller ${seller.storeName}`);
      showToast(`Deleted ${seller.storeName}`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `sellers/${seller.id}`);
    }
  };

  return (
    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Users className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Sellers, Companies &amp; Brands Moderation ({filteredSellers.length})</span>
          </h2>
          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
            Inspect uploaded documents and photos, approve partner accounts, review verification submissions, and assign Official status.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search store or owner..."
            className={`${inputClass} w-44`}
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | SellerAccountType)}
            className={inputClass}
          >
            <option value="all">All Account Types</option>
            <option value="seller">Sellers</option>
            <option value="company">Companies</option>
            <option value="brand">Brands</option>
          </select>
          <select
            value={docFilter}
            onChange={(e) => setDocFilter(e.target.value as 'all' | DocumentReviewStatus)}
            className={inputClass}
          >
            <option value="all">All Docs</option>
            <option value="awaiting_review">Docs Awaiting Review</option>
            <option value="approved">Docs Approved</option>
            <option value="rejected">Docs Rejected</option>
          </select>
          <select
            value={verifFilter}
            onChange={(e) => setVerifFilter(e.target.value as typeof verifFilter)}
            className={inputClass}
          >
            <option value="all">All Verification</option>
            <option value="awaiting_verification">Awaiting Verification</option>
            <option value="verified">Verified</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | Seller['status'])}
            className={inputClass}
          >
            <option value="all">All Statuses</option>
            <option value="pending">Awaiting Approval (Pending)</option>
            <option value="under_review">Under Review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>
      </div>

      {editingSeller && canEdit && (
        <form onSubmit={handleSaveEdit} className="bg-slate-50 dark:bg-[#242424] border border-[#1DB954]/40 rounded-[8px] p-4 space-y-3 text-[13px]">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white">Edit Partner: {editingSeller.storeName}</h3>
            <button type="button" onClick={() => setEditingSeller(null)} className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <select
              value={editForm.accountType}
              onChange={(e) => setEditForm((p) => ({ ...p, accountType: e.target.value as SellerAccountType }))}
              className={nestedInputClass}
            >
              <option value="seller">Seller</option>
              <option value="company">Company / Business</option>
              <option value="brand">Official Brand</option>
            </select>
            <input type="text" required value={editForm.storeName} onChange={(e) => setEditForm((p) => ({ ...p, storeName: e.target.value }))} placeholder="Store / Business Name" className={nestedInputClass} />
            <input type="text" required value={editForm.fullName} onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))} placeholder="Contact Full Name" className={nestedInputClass} />
            <input type="email" required value={editForm.email} onChange={(e) => setEditForm((p) => ({ ...p, email: e.target.value }))} placeholder="Email" className={nestedInputClass} />
            <input type="tel" required value={editForm.phone} onChange={(e) => setEditForm((p) => ({ ...p, phone: e.target.value }))} placeholder="Phone" className={nestedInputClass} />
            <input type="text" required value={editForm.location} onChange={(e) => setEditForm((p) => ({ ...p, location: e.target.value }))} placeholder="Location" className={nestedInputClass} />
            <input type="number" min={0} max={50} step="0.5" value={editForm.commissionRate} onChange={(e) => setEditForm((p) => ({ ...p, commissionRate: e.target.value }))} placeholder="Commission %" className={nestedInputClass} />
          </div>
          <textarea
            rows={2}
            required
            value={editForm.description}
            onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
            placeholder="Business description..."
            className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954]"
          />
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-1.5 bg-[#1DB954] text-black font-bold rounded-[6px]">Save Partner Changes</button>
            <button type="button" onClick={() => setEditingSeller(null)} className="px-4 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-[6px]">Cancel</button>
          </div>
        </form>
      )}

      {filteredSellers.length === 0 ? (
        <p className="text-[13px] text-slate-600 dark:text-[#B3B3B3]">No seller applications match this filter.</p>
      ) : (
        <div className="space-y-3">
          {filteredSellers.map((s) => {
            const hasAppFiles = Boolean(s.documentUrl || s.documentUrls?.length || s.photoUrl || s.photoUrls?.length);
            const hasVerificationFiles = Boolean(s.verificationDocUrls?.length || s.verificationPhotoUrls?.length);
            return (
              <div key={s.id} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 text-[13px] space-y-3">
                {s.status === 'pending' && (
                  <div className="px-3 py-1.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-[6px] flex items-center gap-2 text-[12px] font-semibold text-amber-900 dark:text-amber-300">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>Pending Admin Approval — Partner submitted profile or verification updates awaiting review.</span>
                  </div>
                )}
                <div className="flex flex-wrap justify-between items-start gap-2">
                  <div className="space-y-1">
                    <p className="font-bold text-slate-900 dark:text-white text-[14px]">
                      {s.storeName} <span className="font-normal text-slate-600 dark:text-[#B3B3B3]">({s.fullName})</span>
                    </p>
                    <AccountBadges
                      accountType={s.accountType || 'seller'}
                      status={s.status}
                      verified={Boolean(s.verified)}
                      isOfficial={Boolean(s.isOfficial)}
                      documentReviewStatus={s.documentReviewStatus}
                      verificationStatus={s.verificationStatus}
                    />
                    <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                      {maskEmail(s.email)} · {maskPhone(s.phone)} · ID/Reg Ref: <span className="font-mono">{maskNationalId(s.idDocumentRef)}</span>
                    </p>
                    <p className="text-[12px] text-slate-700 dark:text-[#D4D4D4]">{s.description}</p>
                  </div>
                  {canEdit && (
                    <div className="flex items-center gap-1.5 text-[12px]">
                      <span className="text-slate-600 dark:text-[#B3B3B3]">Commission %:</span>
                      <input
                        type="number"
                        min={0}
                        max={50}
                        value={sellerRates[s.id] ?? String(s.commissionRate ?? defaultCommissionRate)}
                        onChange={(e) => setSellerRates((prev) => ({ ...prev, [s.id]: e.target.value }))}
                        className="w-16 h-7 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white tabular-nums"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const rate = Number(sellerRates[s.id] ?? s.commissionRate ?? defaultCommissionRate);
                          if (!Number.isFinite(rate) || rate < 0 || rate > 50) return;
                          const batch = writeBatch(db);
                          batch.update(doc(db, 'sellers', s.id), { commissionRate: rate, updatedAt: serverTimestamp() });
                          syncStoreFields(batch, s, { commissionRate: rate });
                          await batch.commit();
                          await logAudit('seller_commission_rate', 'sellers', s.id, `Commission rate set to ${rate}%`);
                          showToast(`${s.storeName} commission set to ${rate}%`);
                        }}
                        className="px-2.5 h-7 border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-slate-900 dark:text-white rounded-[6px]"
                      >
                        Save %
                      </button>
                    </div>
                  )}
                </div>

                {/* Application Supporting Docs & Photos */}
                <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-3 space-y-2">
                  <DocumentsGallery
                    title="Application & Official Documents / Photos"
                    documentUrl={s.documentUrl}
                    documentUrls={s.documentUrls}
                    photoUrl={s.photoUrl}
                    photoUrls={s.photoUrls}
                    compact
                  />
                  {hasAppFiles && canApprove && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleDocumentReviewDecision(s, 'approved')}
                        className="px-2.5 py-1 bg-emerald-50 dark:bg-[#1DB954]/15 border border-emerald-300 dark:border-[#1DB954]/30 text-[#15803D] dark:text-[#1DB954] rounded-[6px] text-[11.5px] font-semibold"
                      >
                        Approve Official Docs
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDocumentReviewDecision(s, 'rejected')}
                        className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[11.5px]"
                      >
                        Reject Official Docs
                      </button>
                    </div>
                  )}
                </div>

                {/* Dedicated Verification Submission Docs & Photos */}
                {(hasVerificationFiles || s.verificationStatus === 'awaiting_verification') && (
                  <div className="bg-sky-50/50 dark:bg-sky-500/5 border border-sky-200 dark:border-sky-500/20 rounded-[6px] p-3 space-y-2">
                    <DocumentsGallery
                      title="Badge Verification Supporting Documents & Photos"
                      documentUrls={s.verificationDocUrls}
                      photoUrls={s.verificationPhotoUrls}
                      compact
                    />
                    {canApprove && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleVerificationDecision(s, true, 'verified')}
                          className="px-2.5 py-1 bg-sky-600 text-white rounded-[6px] text-[11.5px] font-bold inline-flex items-center gap-1"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Grant Verified Badge</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleVerificationDecision(s, false, 'rejected')}
                          className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[11.5px]"
                        >
                          Reject Verification
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {canApprove && (
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={reviewNotes[s.id] || ''}
                      onChange={(e) => setReviewNotes((prev) => ({ ...prev, [s.id]: e.target.value }))}
                      placeholder="Optional admin note / rejection reason..."
                      className={`w-full max-w-md h-8 ${nestedInputClass}`}
                    />
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEdit(s)}
                          className="px-2.5 py-1 border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-slate-900 dark:text-white rounded-[6px] text-[12px] inline-flex items-center gap-1"
                        >
                          <Edit2 className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      )}
                      <button type="button" onClick={() => handleSellerDecision(s, 'approved')} className="px-3 py-1 bg-[#1DB954] text-[#000000] rounded-full text-[12px] font-bold">
                        Approve Selling
                      </button>
                      <button type="button" onClick={() => handleSellerDecision(s, 'under_review')} className="px-2.5 py-1 bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-500/30 text-amber-800 dark:text-amber-300 rounded-[6px] text-[12px]">
                        Set Under Review
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleVerificationDecision(
                            s,
                            !s.verified,
                            !s.verified ? 'verified' : 'unsubmitted'
                          )
                        }
                        className="px-2.5 py-1 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 rounded-[6px] text-[12px] inline-flex items-center gap-1"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>{s.verified ? 'Revoke Verified' : 'Grant Verified'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleOfficial(s)}
                        className="px-2.5 py-1 border border-purple-300 dark:border-purple-500/40 text-purple-700 dark:text-purple-300 rounded-[6px] text-[12px] inline-flex items-center gap-1"
                      >
                        <Award className="w-3.5 h-3.5" />
                        <span>{s.isOfficial ? 'Remove Official' : 'Mark Official'}</span>
                      </button>
                      <button type="button" onClick={() => handleSellerDecision(s, 'rejected')} className="px-2.5 py-1 border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-[6px] text-[12px]">
                        Reject
                      </button>
                      <button type="button" onClick={() => handleSellerDecision(s, 'suspended')} className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[12px]">
                        Suspend
                      </button>
                      {canDelete && (
                        <button type="button" onClick={() => handleDeleteSeller(s)} className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[12px] inline-flex items-center gap-1">
                          <Trash2 className="w-3 h-3" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function collectionRefNotif(userId: string) {
  return doc(db, 'users', userId, 'notifications', `notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
}
