import React, { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, FolderTree, Plus, Trash2 } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { Category, Product } from '../../types/marketplace';
import { DEFAULT_COMMISSION_RATE } from '../../lib/checkoutMath';
import { slugify } from '../../utils/format';
import type { AdminAuditFn } from './UsersManagementTab';

interface CategoriesHierarchyTabProps {
  mode: 'categories' | 'subcategories';
  categories: Category[];
  products: Product[];
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function CategoriesHierarchyTab({
  mode,
  categories,
  products,
  canCreate,
  canEdit,
  canDelete,
  logAudit,
  showToast,
}: CategoriesHierarchyTabProps) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string>('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [subTags, setSubTags] = useState('');
  const [commRate, setCommRate] = useState(String(DEFAULT_COMMISSION_RATE));
  const [reassignTargetByCat, setReassignTargetByCat] = useState<Record<string, string>>({});

  const sortedCategories = useMemo(
    () => [...categories].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
    [categories]
  );

  const displayedCategories = useMemo(() => {
    const base =
      mode === 'subcategories'
        ? sortedCategories.filter((c) => Boolean(c.parentId) || c.subcategories.length > 0)
        : sortedCategories;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((c) =>
      `${c.name} ${c.slug} ${c.subcategories.join(' ')} ${c.description || ''}`.toLowerCase().includes(q)
    );
  }, [sortedCategories, mode, search]);

  const computeLevel = (pId: string): number => {
    if (!pId) return 0;
    const parent = categories.find((c) => c.id === pId);
    return parent ? (parent.level ?? 0) + 1 : 1;
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = editingId || slugify(name);
    if (!slug) return;
    if (editingId && !canEdit) {
      showToast('Permission denied to edit categories', 'error');
      return;
    }
    if (!editingId && !canCreate) {
      showToast('Permission denied to create categories', 'error');
      return;
    }

    const level = computeLevel(parentId);
    const payload = {
      name: name.trim(),
      slug,
      iconName: 'Tag',
      parentId: parentId || null,
      level,
      description: description.trim(),
      imageUrl: imageUrl.trim(),
      subcategories: subTags.split(',').map((s) => s.trim()).filter(Boolean),
      commissionRate: Number(commRate),
      sortOrder: editingId
        ? categories.find((c) => c.id === editingId)?.sortOrder ?? categories.length + 1
        : categories.length + 1,
      active: true,
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'categories', slug), payload, { merge: true });
      await logAudit(
        editingId ? 'category_updated' : 'category_created',
        'categories',
        slug,
        `${payload.name} (level ${level}, ${payload.commissionRate}% fee)`,
        editingId || '',
        JSON.stringify({ name: payload.name, parentId: payload.parentId, commissionRate: payload.commissionRate })
      );
      setEditingId(null);
      setName('');
      setParentId('');
      setDescription('');
      setImageUrl('');
      setSubTags('');
      setCommRate(String(DEFAULT_COMMISSION_RATE));
      showToast(`Saved ${payload.name}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `categories/${slug}`);
    }
  };

  const handleMove = async (cat: Category, dir: -1 | 1) => {
    const idx = sortedCategories.findIndex((c) => c.id === cat.id);
    const swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= sortedCategories.length) return;
    const other = sortedCategories[swapIdx];
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'categories', cat.id), { sortOrder: other.sortOrder, updatedAt: serverTimestamp() });
      batch.update(doc(db, 'categories', other.id), { sortOrder: cat.sortOrder, updatedAt: serverTimestamp() });
      await batch.commit();
      showToast('Category order updated');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'categories');
    }
  };

  const handleSafeDelete = async (cat: Category) => {
    const linkedProducts = products.filter((p) => p.categoryId === cat.id);
    const childCats = categories.filter((c) => c.parentId === cat.id);
    if (childCats.length > 0) {
      showToast(`Cannot delete "${cat.name}" while ${childCats.length} child subcategory(ies) reference it.`, 'error');
      return;
    }

    const reassignTo = reassignTargetByCat[cat.id];
    if (linkedProducts.length > 0 && !reassignTo) {
      showToast(
        `${linkedProducts.length} product(s) belong to "${cat.name}". Select a target category to reassign before deleting.`,
        'error'
      );
      return;
    }

    try {
      if (linkedProducts.length > 0 && reassignTo) {
        const batch = writeBatch(db);
        for (const p of linkedProducts) {
          batch.update(doc(db, 'products', p.id), { categoryId: reassignTo, updatedAt: serverTimestamp() });
        }
        batch.delete(doc(db, 'categories', cat.id));
        await batch.commit();
      } else {
        await deleteDoc(doc(db, 'categories', cat.id));
      }
      await logAudit(
        'category_deleted',
        'categories',
        cat.id,
        `Deleted "${cat.name}"${reassignTo ? ` (reassigned ${linkedProducts.length} products to ${reassignTo})` : ''}`,
        cat.name,
        'deleted'
      );
      showToast(`Deleted "${cat.name}"`, 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `categories/${cat.id}`);
    }
  };

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  const nestedInputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  return (
    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 text-[13px] shadow-xs dark:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FolderTree className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>{mode === 'subcategories' ? 'Nested Subcategories & Hierarchy' : 'Categories & Commission Rates'} ({displayedCategories.length})</span>
          </h2>
          <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
            Create unlimited nested category levels, reorder navigation, and configure default 7% or category-specific fees.
          </p>
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search category or tag..."
          className={`${inputClass} w-52`}
        />
      </div>

      {(canCreate || (editingId && canEdit)) && (
        <form onSubmit={handleSave} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Category / Subcategory Name</label>
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Smartphones & Accessories" className={`w-full ${nestedInputClass}`} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Parent Category (Optional)</label>
            <select value={parentId} onChange={(e) => setParentId(e.target.value)} className={`w-full ${nestedInputClass}`}>
              <option value="">Top-Level Category</option>
              {sortedCategories
                .filter((c) => c.id !== editingId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {'— '.repeat(c.level ?? 0)}{c.name}
                  </option>
                ))}
            </select>
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Commission % (default {DEFAULT_COMMISSION_RATE}%)</label>
            <input type="number" min={0} max={50} step="0.5" value={commRate} onChange={(e) => setCommRate(e.target.value)} className={`w-full tabular-nums ${nestedInputClass}`} />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Subcategory Filter Tags (comma-separated)</label>
            <input type="text" value={subTags} onChange={(e) => setSubTags(e.target.value)} placeholder="Smartphones, Tablets, Chargers..." className={`w-full ${nestedInputClass}`} />
          </div>
          <div>
            <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">Image URL (optional)</label>
            <input type="text" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} placeholder="https://..." className={`w-full ${nestedInputClass}`} />
          </div>
          <div className="sm:col-span-3">
            <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Short description (optional)" className={`w-full ${nestedInputClass}`} />
          </div>
          <div className="sm:col-span-3 flex gap-2">
            <button type="submit" className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-[6px] inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4" />
              <span>{editingId ? 'Update Category' : 'Save Category'}</span>
            </button>
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setName('');
                  setParentId('');
                  setSubTags('');
                }}
                className="px-4 py-2 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-[6px]"
              >
                Cancel Edit
              </button>
            )}
          </div>
        </form>
      )}

      <div className="divide-y divide-slate-200 dark:divide-white/10">
        {displayedCategories.map((c) => {
          const linkedCount = products.filter((p) => p.categoryId === c.id).length;
          const parentName = c.parentId ? categories.find((x) => x.id === c.parentId)?.name : null;
          return (
            <div key={c.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {'↳ '.repeat(c.level ?? (c.parentId ? 1 : 0))}{c.name}
                  </span>
                  <span className="text-[11px] font-mono text-[#15803D] dark:text-[#1DB954]">{c.commissionRate}% fee</span>
                  {parentName && (
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3]">
                      Parent: {parentName}
                    </span>
                  )}
                </div>
                <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                  {linkedCount} product(s) · Tags: {c.subcategories.join(', ') || 'None'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {canEdit && (
                  <>
                    <button type="button" onClick={() => handleMove(c, -1)} className="p-1.5 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white rounded-[6px]" aria-label="Move up">
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button type="button" onClick={() => handleMove(c, 1)} className="p-1.5 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3] hover:text-slate-900 dark:hover:text-white rounded-[6px]" aria-label="Move down">
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(c.id);
                        setName(c.name);
                        setParentId(c.parentId || '');
                        setDescription(c.description || '');
                        setImageUrl(c.imageUrl || '');
                        setSubTags(c.subcategories.join(', '));
                        setCommRate(String(c.commissionRate));
                      }}
                      className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                    >
                      Edit
                    </button>
                  </>
                )}
                {canDelete && (
                  <div className="flex items-center gap-1.5">
                    {linkedCount > 0 && (
                      <select
                        value={reassignTargetByCat[c.id] || ''}
                        onChange={(e) => setReassignTargetByCat((p) => ({ ...p, [c.id]: e.target.value }))}
                        className="h-7 px-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white text-[11px]"
                      >
                        <option value="">Reassign to...</option>
                        {sortedCategories
                          .filter((x) => x.id !== c.id)
                          .map((x) => (
                            <option key={x.id} value={x.id}>{x.name}</option>
                          ))}
                      </select>
                    )}
                    <button
                      type="button"
                      onClick={() => handleSafeDelete(c)}
                      className="p-1.5 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-[6px]"
                      aria-label="Delete category"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
