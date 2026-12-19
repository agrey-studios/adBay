import React, { useMemo, useState } from 'react';
import { Award, Clock, Edit2, Plus, ShieldCheck, Store as StoreIcon, Trash2 } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { Seller, SellerAccountType, Store, UserProfile } from '../../types/marketplace';
import { slugify } from '../../utils/format';
import { maskEmail } from '../../utils/privacy';
import { AccountBadges } from '../common/AccountBadges';
import type { AdminAuditFn } from './UsersManagementTab';

interface StoresManagementTabProps {
  stores: Store[];
  sellers: Seller[];
  users: UserProfile[];
  defaultCommissionRate: number;
  canCreate: boolean;
  canEdit: boolean;
  canApprove: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function StoresManagementTab({
  stores,
  sellers,
  users,
  defaultCommissionRate,
  canCreate,
  canEdit,
  canApprove,
  canDelete,
  logAudit,
  showToast,
}: StoresManagementTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Store['status']>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | SellerAccountType>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [storeName, setStoreName] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [accountType, setAccountType] = useState<SellerAccountType>('seller');
  const [location, setLocation] = useState('Nairobi CBD');
  const [description, setDescription] = useState('');
  const [commRate, setCommRate] = useState(String(defaultCommissionRate));
  const [createOfficial, setCreateOfficial] = useState(false);
  const [transferOwnerByStore, setTransferOwnerByStore] = useState<Record<string, string>>({});

  const filteredStores = useMemo(() => {
    const q = search.trim().toLowerCase();
    return stores.filter((st) => {
      if (statusFilter !== 'all' && st.status !== statusFilter) return false;
      const acct = st.accountType || 'seller';
      if (typeFilter !== 'all' && acct !== typeFilter) return false;
      if (q) {
        const hay = `${st.storeName} ${st.slug} ${st.description} ${st.ownerId}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [stores, search, statusFilter, typeFilter]);

  // Inline edit state
  const [editingStore, setEditingStore] = useState<Store | null>(null);
  const [editName, setEditName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editAccountType, setEditAccountType] = useState<SellerAccountType>('seller');
  const [editCommRate, setEditCommRate] = useState(String(defaultCommissionRate));
  const [editStatus, setEditStatus] = useState<Store['status']>('approved');
  const [editVerified, setEditVerified] = useState(false);
  const [editOfficial, setEditOfficial] = useState(false);

  const nestedInputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  const handleCreateStore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canCreate) {
      showToast('Permission denied', 'error');
      return;
    }
    const targetOwner = users.find((u) => u.uid === ownerId);
    const id = ownerId || `store-${slugify(storeName)}-${Date.now().toString().slice(-4)}`;
    const slug = slugify(storeName) || id;

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'stores', id), {
        ownerId: ownerId || id,
        accountType,
        storeName: storeName.trim(),
        slug,
        description: description.trim(),
        location: location.trim(),
        status: 'approved',
        verified: false,
        isOfficial: createOfficial,
        commissionRate: Number(commRate),
        ratingAvg: 5,
        totalSalesKES: 0,
        isDemo: false,
        updatedAt: serverTimestamp(),
      });
      if (targetOwner) {
        batch.set(
          doc(db, 'sellers', id),
          {
            ownerId: targetOwner.uid,
            accountType,
            fullName: targetOwner.displayName || storeName.trim(),
            storeName: storeName.trim(),
            slug,
            email: targetOwner.email,
            phone: targetOwner.phone || '0700000000',
            description: description.trim(),
            location: location.trim(),
            idDocumentRef: 'ADMIN-CREATED',
            payoutMethod: 'mpesa',
            payoutAccountMasked: 'Pending M-Pesa',
            agreedPolicy: true,
            status: 'approved',
            verified: false,
            isOfficial: createOfficial,
            verificationStatus: 'unsubmitted',
            documentReviewStatus: 'none',
            commissionRate: Number(commRate),
            ratingAvg: 5,
            totalSalesKES: 0,
            isDemo: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      await batch.commit();
      await logAudit('store_created', 'stores', id, `Created store "${storeName.trim()}"`, '', storeName.trim());
      setStoreName('');
      setDescription('');
      setCreateOfficial(false);
      setShowCreate(false);
      showToast(`Store "${storeName.trim()}" created`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `stores/${id}`);
    }
  };

  const openEditStore = (st: Store) => {
    setEditingStore(st);
    setEditName(st.storeName);
    setEditLocation(st.location);
    setEditDescription(st.description);
    setEditAccountType(st.accountType || 'seller');
    setEditCommRate(String(st.commissionRate ?? defaultCommissionRate));
    setEditStatus(st.status);
    setEditVerified(Boolean(st.verified));
    setEditOfficial(Boolean(st.isOfficial));
  };

  const handleSaveStoreEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStore || !canEdit) return;
    const rate = Number(editCommRate);
    const cleanSlug = slugify(editName) || editingStore.slug;
    try {
      const batch = writeBatch(db);
      batch.set(
        doc(db, 'stores', editingStore.id),
        {
          storeName: editName.trim(),
          slug: cleanSlug,
          location: editLocation.trim(),
          description: editDescription.trim(),
          accountType: editAccountType,
          commissionRate: Number.isFinite(rate) ? rate : defaultCommissionRate,
          status: editStatus,
          verified: editVerified,
          isOfficial: editOfficial,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      if (sellers.some((s) => s.id === editingStore.id)) {
        batch.update(doc(db, 'sellers', editingStore.id), {
          storeName: editName.trim(),
          slug: cleanSlug,
          location: editLocation.trim(),
          description: editDescription.trim(),
          accountType: editAccountType,
          commissionRate: Number.isFinite(rate) ? rate : defaultCommissionRate,
          status: editStatus,
          verified: editVerified,
          isOfficial: editOfficial,
          verificationStatus: editVerified ? 'verified' : 'unsubmitted',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAudit(
        'store_updated',
        'stores',
        editingStore.id,
        `Updated store "${editName.trim()}" (${editStatus}, official=${editOfficial}, verified=${editVerified})`
      );
      showToast(`Updated ${editName.trim()}`);
      setEditingStore(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `stores/${editingStore.id}`);
    }
  };

  const handleStatusChange = async (st: Store, status: Store['status']) => {
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'stores', st.id), { status, updatedAt: serverTimestamp() }, { merge: true });
      if (sellers.some((s) => s.id === st.id)) {
        batch.update(doc(db, 'sellers', st.id), { status, updatedAt: serverTimestamp() });
      }
      await batch.commit();
      await logAudit(`store_${status}`, 'stores', st.id, `${st.storeName} -> ${status}`, st.status, status);
      showToast(`${st.storeName} marked ${status}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `stores/${st.id}`);
    }
  };

  const handleToggleVerified = async (st: Store) => {
    const nextVerified = !st.verified;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'stores', st.id), { verified: nextVerified, updatedAt: serverTimestamp() }, { merge: true });
      if (sellers.some((s) => s.id === st.id)) {
        batch.update(doc(db, 'sellers', st.id), {
          verified: nextVerified,
          verificationStatus: nextVerified ? 'verified' : 'unsubmitted',
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAudit(
        'store_verified_toggle',
        'stores',
        st.id,
        `${st.storeName} verified=${nextVerified}`,
        String(st.verified),
        String(nextVerified)
      );
      showToast(`${st.storeName} ${nextVerified ? 'verified' : 'unverified'}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `stores/${st.id}`);
    }
  };

  const handleToggleOfficial = async (st: Store) => {
    const nextOfficial = !st.isOfficial;
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'stores', st.id), { isOfficial: nextOfficial, updatedAt: serverTimestamp() }, { merge: true });
      if (sellers.some((s) => s.id === st.id)) {
        batch.update(doc(db, 'sellers', st.id), {
          isOfficial: nextOfficial,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAudit(
        'store_official_toggle',
        'stores',
        st.id,
        `${st.storeName} isOfficial=${nextOfficial}`,
        String(Boolean(st.isOfficial)),
        String(nextOfficial)
      );
      showToast(`${st.storeName} ${nextOfficial ? 'marked Official' : 'removed Official badge'}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `stores/${st.id}`);
    }
  };

  const handleTransferOwnership = async (st: Store) => {
    const nextOwnerId = transferOwnerByStore[st.id];
    if (!nextOwnerId || nextOwnerId === st.ownerId) return;
    const nextUser = users.find((u) => u.uid === nextOwnerId);
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'stores', st.id), { ownerId: nextOwnerId, updatedAt: serverTimestamp() }, { merge: true });
      if (sellers.some((s) => s.id === st.id)) {
        batch.update(doc(db, 'sellers', st.id), {
          ownerId: nextOwnerId,
          ...(nextUser?.email ? { email: nextUser.email } : {}),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      await logAudit(
        'store_ownership_transferred',
        'stores',
        st.id,
        `Transferred "${st.storeName}" owner to ${nextUser?.email || nextOwnerId}`,
        st.ownerId,
        nextOwnerId
      );
      showToast(`Transferred ${st.storeName} ownership`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `stores/${st.id}`);
    }
  };

  const handleDeleteStore = async (st: Store) => {
    try {
      await deleteDoc(doc(db, 'stores', st.id));
      await logAudit('store_deleted', 'stores', st.id, `Deleted store "${st.storeName}"`, st.storeName, 'deleted');
      showToast(`Deleted store ${st.storeName}`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `stores/${st.id}`);
    }
  };

  return (
    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[13px] shadow-xs dark:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <StoreIcon className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Stores, Companies &amp; Ownership Control ({filteredStores.length})</span>
          </h2>
          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
            Manage storefronts, business types, official &amp; verification badges, suspensions, and ownership transfers.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search store name..."
            className="h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px] w-44"
          />
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | SellerAccountType)}
            className="h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px]"
          >
            <option value="all">All Types</option>
            <option value="seller">Sellers</option>
            <option value="company">Companies</option>
            <option value="brand">Brands</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | Store['status'])}
            className="h-9 px-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[12.5px]"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="under_review">Under Review</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="suspended">Suspended</option>
          </select>
          {canCreate && (
            <button
              type="button"
              onClick={() => setShowCreate((v) => !v)}
              className="px-3.5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12.5px] font-bold rounded-[6px] inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{showCreate ? 'Close Form' : 'Create Store'}</span>
            </button>
          )}
        </div>
      </div>

      {showCreate && canCreate && (
        <form onSubmit={handleCreateStore} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input type="text" required value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="Store / Business Name" className={nestedInputClass} />
          <select value={accountType} onChange={(e) => setAccountType(e.target.value as SellerAccountType)} className={nestedInputClass}>
            <option value="seller">Seller Account</option>
            <option value="company">Company / Business</option>
            <option value="brand">Official Brand</option>
          </select>
          <select value={ownerId} onChange={(e) => setOwnerId(e.target.value)} className={nestedInputClass}>
            <option value="">Select Store Owner</option>
            {users.map((u) => (
              <option key={u.uid} value={u.uid}>
                {u.displayName} ({maskEmail(u.email)})
              </option>
            ))}
          </select>
          <input type="text" required value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location (e.g. Nairobi CBD)" className={nestedInputClass} />
          <input type="number" min={0} max={50} value={commRate} onChange={(e) => setCommRate(e.target.value)} placeholder="Commission %" className={`tabular-nums ${nestedInputClass}`} />
          <label className="flex items-center gap-2 text-[12.5px] text-slate-800 dark:text-white px-1">
            <input type="checkbox" checked={createOfficial} onChange={(e) => setCreateOfficial(e.target.checked)} className="accent-[#1DB954]" />
            <span>Mark as Official Partner</span>
          </label>
          <textarea rows={2} required value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Store description..." className="sm:col-span-2 p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] focus:outline-none focus:border-[#1DB954]" />
          <button type="submit" className="sm:col-span-2 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
            Create Storefront
          </button>
        </form>
      )}

      {editingStore && canEdit && (
        <form onSubmit={handleSaveStoreEdit} className="bg-slate-50 dark:bg-[#242424] border border-[#1DB954]/40 rounded-[8px] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white">Edit Store: {editingStore.storeName}</h3>
            <button type="button" onClick={() => setEditingStore(null)} className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
              Close
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <input type="text" required value={editName} onChange={(e) => setEditName(e.target.value)} placeholder="Store Name" className={nestedInputClass} />
            <input type="text" required value={editLocation} onChange={(e) => setEditLocation(e.target.value)} placeholder="Location" className={nestedInputClass} />
            <select value={editAccountType} onChange={(e) => setEditAccountType(e.target.value as SellerAccountType)} className={nestedInputClass}>
              <option value="seller">Seller</option>
              <option value="company">Company</option>
              <option value="brand">Brand</option>
            </select>
            <input type="number" min={0} max={50} step="0.5" value={editCommRate} onChange={(e) => setEditCommRate(e.target.value)} placeholder="Commission %" className={nestedInputClass} />
            <select value={editStatus} onChange={(e) => setEditStatus(e.target.value as Store['status'])} className={nestedInputClass}>
              <option value="pending">Pending (Awaiting Approval)</option>
              <option value="under_review">Under Review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="suspended">Suspended</option>
            </select>
            <div className="flex items-center gap-4 px-1">
              <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-800 dark:text-white">
                <input type="checkbox" checked={editVerified} onChange={(e) => setEditVerified(e.target.checked)} className="accent-[#1DB954]" />
                <span>Verified</span>
              </label>
              <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-800 dark:text-white">
                <input type="checkbox" checked={editOfficial} onChange={(e) => setEditOfficial(e.target.checked)} className="accent-[#1DB954]" />
                <span>Official</span>
              </label>
            </div>
          </div>
          <textarea rows={2} required value={editDescription} onChange={(e) => setEditDescription(e.target.value)} placeholder="Store description..." className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954]" />
          <div className="flex gap-2">
            <button type="submit" className="px-4 py-1.5 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px]">
              Save Store Changes
            </button>
            <button type="button" onClick={() => setEditingStore(null)} className="px-4 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-[6px]">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {filteredStores.length === 0 ? (
          <p className="text-slate-600 dark:text-[#B3B3B3]">No storefronts match your filter.</p>
        ) : (
          filteredStores.map((st) => (
          <div key={st.id} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-2.5">
            {st.status === 'pending' && (
              <div className="px-3 py-1.5 bg-amber-50 dark:bg-amber-500/10 border border-amber-300 dark:border-amber-500/30 rounded-[6px] flex items-center gap-2 text-[12px] font-semibold text-amber-900 dark:text-amber-300">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Pending Admin Approval — Store updates submitted and awaiting review.</span>
              </div>
            )}
            <div className="flex flex-wrap justify-between gap-2">
              <div className="space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">{st.storeName}</p>
                <AccountBadges
                  accountType={st.accountType || 'seller'}
                  status={st.status}
                  verified={Boolean(st.verified)}
                  isOfficial={Boolean(st.isOfficial)}
                />
                <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                  Owner Ref: <span className="font-mono text-slate-800 dark:text-white/80">{st.ownerId.slice(0, 8)}</span> · Commission: {st.commissionRate ?? defaultCommissionRate}%
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => openEditStore(st)}
                    className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-900 dark:text-white rounded-[6px] text-[12px] inline-flex items-center gap-1"
                  >
                    <Edit2 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                )}
                {canApprove && (
                  <>
                    <button type="button" onClick={() => handleStatusChange(st, 'approved')} className="px-2.5 py-1 bg-[#1DB954] text-black rounded-[6px] text-[12px] font-bold">
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleVerified(st)}
                      className="px-2.5 py-1 border border-sky-300 dark:border-sky-500/40 text-sky-700 dark:text-sky-300 rounded-[6px] text-[12px] inline-flex items-center gap-1"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      <span>{st.verified ? 'Remove Verified' : 'Mark Verified'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleOfficial(st)}
                      className="px-2.5 py-1 border border-purple-300 dark:border-purple-500/40 text-purple-700 dark:text-purple-300 rounded-[6px] text-[12px] inline-flex items-center gap-1"
                    >
                      <Award className="w-3.5 h-3.5" />
                      <span>{st.isOfficial ? 'Remove Official' : 'Mark Official'}</span>
                    </button>
                    <button type="button" onClick={() => handleStatusChange(st, 'suspended')} className="px-2.5 py-1 border border-amber-300 dark:border-[#F59E0B]/40 text-amber-800 dark:text-[#FDE68A] rounded-[6px] text-[12px]">
                      Suspend
                    </button>
                  </>
                )}
                {canDelete && (
                  <button type="button" onClick={() => handleDeleteStore(st)} className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[12px] inline-flex items-center gap-1">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                )}
              </div>

              {canEdit && (
                <div className="flex items-center gap-1.5">
                  <select
                    value={transferOwnerByStore[st.id] || ''}
                    onChange={(e) => setTransferOwnerByStore((p) => ({ ...p, [st.id]: e.target.value }))}
                    className="h-8 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] max-w-[200px]"
                  >
                    <option value="">Transfer owner...</option>
                    {users.map((u) => (
                      <option key={u.uid} value={u.uid}>
                        {u.displayName} ({maskEmail(u.email)})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => handleTransferOwnership(st)}
                    className="px-2.5 h-8 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] hover:bg-slate-100 dark:hover:bg-[#2A2A2A] text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                  >
                    Transfer
                  </button>
                </div>
              )}
            </div>
          </div>
          ))
        )}
      </div>
    </div>
  );
}
