import React, { useMemo, useState } from 'react';
import { Edit2, Package, Plus, Trash2, UploadCloud } from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, uploadMarketplaceFile } from '../../lib/firebase';
import { Brand, Category, HandlingTag, Product, ProductWeightUnit, Seller, Store } from '../../types/marketplace';
import { convertWeightToKg, WEIGHT_UNIT_OPTIONS } from '../../data/categoryTemplates';
import { formatKES, matchesProductSearch, slugify } from '../../utils/format';
import { IMG_SMARTPHONE } from '../../data/seedCatalog';
import type { AdminAuditFn } from './UsersManagementTab';

const HANDLING_TAG_OPTIONS: Array<{ value: HandlingTag; label: string }> = [
  { value: 'bulky', label: 'Bulky' },
  { value: 'fragile', label: 'Fragile' },
  { value: 'heavy', label: 'Heavy' },
  { value: 'oversized', label: 'Oversized' },
  { value: 'perishable', label: 'Perishable' },
  { value: 'liquid', label: 'Liquid' },
];

interface ProductsManagementTabProps {
  products: Product[];
  categories: Category[];
  brands: Brand[];
  sellers: Seller[];
  stores: Store[];
  actorUid: string;
  canCreate: boolean;
  canEdit: boolean;
  canApprove: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function ProductsManagementTab({
  products,
  categories,
  brands,
  sellers,
  stores,
  actorUid,
  canCreate,
  canEdit,
  canApprove,
  canDelete,
  logAudit,
  showToast,
}: ProductsManagementTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | Product['status']>('all');
  const [catFilter, setCatFilter] = useState('all');
  const [tagFilter, setTagFilter] = useState<'all' | HandlingTag>('all');
  const [expressFilter, setExpressFilter] = useState<'all' | 'express' | 'no_express'>('all');
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Form fields
  const [sellerId, setSellerId] = useState('');
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [brand, setBrand] = useState('');
  const [priceKES, setPriceKES] = useState('');
  const [originalPriceKES, setOriginalPriceKES] = useState('');
  const [stock, setStock] = useState('10');
  const [condition, setCondition] = useState<'new' | 'refurbished'>('new');
  const [description, setDescription] = useState('');
  const [imagesText, setImagesText] = useState(IMG_SMARTPHONE);
  const [variationsText, setVariationsText] = useState('');
  const [specsText, setSpecsText] = useState('');
  const [weightValue, setWeightValue] = useState('');
  const [weightUnit, setWeightUnit] = useState<ProductWeightUnit>('kg');
  const [dimensionsCm, setDimensionsCm] = useState('');
  const [shippingInfo, setShippingInfo] = useState('');
  const [handlingTags, setHandlingTags] = useState<HandlingTag[]>([]);
  const [expressDeliveryEnabled, setExpressDeliveryEnabled] = useState(true);
  const [expressDeliveryFeeKES, setExpressDeliveryFeeKES] = useState('550');
  const [deliveryFeeKES, setDeliveryFeeKES] = useState('250');
  const [isFlashDeal, setIsFlashDeal] = useState(false);
  const [isFeatured, setIsFeatured] = useState(false);
  const [status, setStatus] = useState<Product['status']>('active');

  const sellerOptions = useMemo(() => {
    const map = new Map<string, { id: string; name: string; verified: boolean }>();
    for (const s of sellers) {
      map.set(s.id, { id: s.id, name: s.storeName, verified: Boolean(s.verified) });
    }
    for (const st of stores) {
      if (!map.has(st.id)) {
        map.set(st.id, { id: st.id, name: st.storeName, verified: Boolean(st.verified) });
      }
    }
    if (!map.has(actorUid)) {
      map.set(actorUid, { id: actorUid, name: 'adBay Direct', verified: true });
    }
    return Array.from(map.values());
  }, [sellers, stores, actorUid]);

  const activeCategory = useMemo(
    () => categories.find((c) => c.id === categoryId) || categories[0],
    [categories, categoryId]
  );

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (catFilter !== 'all' && p.categoryId !== catFilter) return false;
      if (tagFilter !== 'all' && !(p.handlingTags || []).includes(tagFilter)) return false;
      if (expressFilter === 'express' && p.expressDeliveryEnabled === false) return false;
      if (expressFilter === 'no_express' && p.expressDeliveryEnabled !== false) return false;
      return matchesProductSearch(p, search);
    });
  }, [products, search, statusFilter, catFilter, tagFilter, expressFilter]);

  const resetForm = () => {
    setEditingId(null);
    setSellerId(sellerOptions[0]?.id || actorUid);
    setName('');
    setSku(`ADB-${Date.now().toString().slice(-5)}`);
    setCategoryId(categories[0]?.id || 'electronics');
    setSubcategory('');
    setBrand('');
    setPriceKES('');
    setOriginalPriceKES('');
    setStock('10');
    setCondition('new');
    setDescription('');
    setImagesText(IMG_SMARTPHONE);
    setVariationsText('');
    setSpecsText('');
    setWeightValue('');
    setWeightUnit('kg');
    setDimensionsCm('');
    setShippingInfo('');
    setHandlingTags([]);
    setExpressDeliveryEnabled(true);
    setExpressDeliveryFeeKES('550');
    setDeliveryFeeKES('250');
    setIsFlashDeal(false);
    setIsFeatured(false);
    setStatus('active');
  };

  const openCreate = () => {
    resetForm();
    setShowForm(true);
  };

  const openEdit = (p: Product) => {
    setEditingId(p.id);
    setSellerId(p.sellerId);
    setName(p.name);
    setSku(p.sku);
    setCategoryId(p.categoryId);
    setSubcategory(p.subcategory || '');
    setBrand(p.brand || '');
    setPriceKES(String(p.priceKES));
    setOriginalPriceKES(p.originalPriceKES ? String(p.originalPriceKES) : '');
    setStock(String(p.stock));
    setCondition(p.condition);
    setDescription(p.description);
    setImagesText(p.images.join('\n'));
    setVariationsText(
      (p.variations || []).map((v) => `${v.name}: ${v.options.join(', ')}`).join(' | ')
    );
    setSpecsText(
      Object.entries(p.specs || {})
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n')
    );
    setWeightValue(
      p.weightValue !== undefined
        ? String(p.weightValue)
        : p.weightKg !== undefined
        ? String(p.weightKg)
        : ''
    );
    setWeightUnit(p.weightUnit || 'kg');
    setDimensionsCm(p.dimensionsCm || '');
    setShippingInfo(p.shippingInfo || '');
    setHandlingTags(Array.isArray(p.handlingTags) ? p.handlingTags : []);
    setExpressDeliveryEnabled(p.expressDeliveryEnabled !== false);
    setExpressDeliveryFeeKES(String(p.expressDeliveryFeeKES ?? 550));
    setDeliveryFeeKES(String(p.deliveryFeeKES ?? 250));
    setIsFlashDeal(Boolean(p.isFlashDeal));
    setIsFeatured(Boolean(p.isFeatured));
    setStatus(p.status);
    setShowForm(true);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadMarketplaceFile(`products/${actorUid}`, file);
      setImagesText((prev) => {
        const lines = prev
          .split(/[\n,]+/)
          .map((x) => x.trim())
          .filter(Boolean);
        return [...lines, url].slice(0, 8).join('\n');
      });
      showToast('Product image uploaded');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingId && !canEdit) {
      showToast('Permission denied', 'error');
      return;
    }
    if (!editingId && !canCreate) {
      showToast('Permission denied', 'error');
      return;
    }

    const cleanName = name.trim();
    const cleanSku = sku.trim().toUpperCase();
    const cleanDesc = description.trim();
    const numericPrice = Number(priceKES);
    const numericOrig = Number(originalPriceKES);
    const numericStock = Math.max(0, Math.floor(Number(stock) || 0));
    const images = imagesText
      .split(/[\n,]+/)
      .map((x) => x.trim())
      .filter(Boolean)
      .slice(0, 8);

    if (cleanName.length < 3 || cleanSku.length < 2 || cleanDesc.length < 10 || !(numericPrice > 0) || images.length === 0) {
      showToast('Enter valid name (min 3 chars), SKU (min 2 chars), description (min 10 chars), price > 0, and at least 1 image.', 'error');
      return;
    }

    const chosenSeller = sellerOptions.find((s) => s.id === sellerId) || sellerOptions[0];
    const docId = editingId || `prod-${slugify(cleanName).slice(0, 32) || 'item'}-${Date.now().toString().slice(-5)}`;
    const slug = slugify(cleanName) || docId;
    const discountPercent =
      numericOrig > numericPrice ? Math.min(95, Math.round(((numericOrig - numericPrice) / numericOrig) * 100)) : 0;

    const variations = variationsText
      .split('|')
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const [vName, rest] = part.split(':');
        return {
          name: (vName || '').trim(),
          options: (rest || '')
            .split(',')
            .map((o) => o.trim())
            .filter(Boolean),
        };
      })
      .filter((v) => v.name && v.options.length > 0)
      .slice(0, 12);

    const payload: Record<string, unknown> = {
      sellerId: chosenSeller.id,
      storeId: chosenSeller.id,
      sellerName: chosenSeller.name,
      sellerVerified: chosenSeller.verified,
      name: cleanName.slice(0, 180),
      slug: slug.slice(0, 190),
      sku: cleanSku.slice(0, 64),
      categoryId: categoryId || activeCategory?.id || 'electronics',
      subcategory: subcategory.trim().slice(0, 80),
      brand: brand.trim().slice(0, 80),
      description: cleanDesc.slice(0, 4000),
      priceKES: numericPrice,
      stock: numericStock,
      images,
      condition,
      freeDelivery: false,
      deliveryFeeKES: Math.max(0, Number(deliveryFeeKES) || 0),
      expressDeliveryEnabled,
      ...(expressDeliveryEnabled
        ? { expressDeliveryFeeKES: Math.max(0, Number(expressDeliveryFeeKES) || 0) }
        : {}),
      handlingTags,
      isFlashDeal,
      isFeatured,
      status,
      updatedAt: serverTimestamp(),
    };
    const parsedSpecs: Record<string, string> = {};
    specsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .forEach((line) => {
        const sep = line.indexOf(':');
        if (sep > 0) {
          const k = line.slice(0, sep).trim().slice(0, 80);
          const v = line.slice(sep + 1).trim().slice(0, 200);
          if (k && v) parsedSpecs[k] = v;
        }
      });

    if (Object.keys(parsedSpecs).length > 0) {
      payload.specs = parsedSpecs;
    }
    if (numericOrig > 0) payload.originalPriceKES = numericOrig;
    if (discountPercent > 0) payload.discountPercent = discountPercent;
    if (variations.length > 0) payload.variations = variations;
    if (weightValue && Number(weightValue) > 0) {
      const valNum = Number(weightValue);
      payload.weightValue = valNum;
      payload.weightUnit = weightUnit;
      payload.weightKg = convertWeightToKg(valNum, weightUnit);
    }
    if (dimensionsCm.trim()) payload.dimensionsCm = dimensionsCm.trim().slice(0, 80);
    if (shippingInfo.trim()) payload.shippingInfo = shippingInfo.trim().slice(0, 300);

    setSaving(true);
    try {
      if (editingId) {
        await updateDoc(doc(db, 'products', editingId), payload);
        await logAudit('product_updated', 'products', editingId, `Updated product ${cleanName}`);
        showToast(`Updated "${cleanName}"`);
      } else {
        await setDoc(doc(db, 'products', docId), {
          ...payload,
          ratingAvg: 5,
          reviewCount: 0,
          salesCount: 0,
          isDemo: false,
          createdAt: serverTimestamp(),
        });
        await logAudit('product_created', 'products', docId, `Created product ${cleanName}`);
        showToast(`Created "${cleanName}"`);
      }
      setShowForm(false);
      setEditingId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `products/${docId}`);
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';
  const nestedInputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  return (
    <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Package className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <span>Catalog Products ({filteredProducts.length})</span>
        </h2>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Product #, SKU, name, store..."
            className={`${inputClass} w-52`}
          />
          <select
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className={inputClass}
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
          <select
            value={tagFilter}
            onChange={(e) => setTagFilter(e.target.value as 'all' | HandlingTag)}
            className={inputClass}
          >
            <option value="all">All Handling</option>
            {HANDLING_TAG_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <select
            value={expressFilter}
            onChange={(e) => setExpressFilter(e.target.value as typeof expressFilter)}
            className={inputClass}
          >
            <option value="all">All Shipping</option>
            <option value="express">Express Enabled</option>
            <option value="no_express">Home Delivery Only</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | Product['status'])}
            className={inputClass}
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="pending">Pending</option>
            <option value="draft">Draft</option>
            <option value="suspended">Suspended</option>
          </select>
          {canCreate && (
            <button
              type="button"
              onClick={showForm ? () => setShowForm(false) : openCreate}
              className="px-3.5 h-9 bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12.5px] font-bold rounded-[6px] inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>{showForm ? 'Close Form' : 'Add Product'}</span>
            </button>
          )}
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="bg-slate-50 dark:bg-[#242424] border border-[#1DB954]/40 rounded-[8px] p-4 space-y-3 text-[13px]">
          <div className="flex items-center justify-between">
            <h3 className="font-bold text-slate-900 dark:text-white">
              {editingId ? `Edit Product: ${name}` : 'Create Marketplace Product'}
            </h3>
            <button type="button" onClick={() => setShowForm(false)} className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
              Close
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {!editingId && (
              <select value={sellerId} onChange={(e) => setSellerId(e.target.value)} className={nestedInputClass}>
                {sellerOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    Store: {s.name}
                  </option>
                ))}
              </select>
            )}
            <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Product Title" className={nestedInputClass} />
            <input type="text" required value={sku} onChange={(e) => setSku(e.target.value)} placeholder="SKU" className={`${nestedInputClass} font-mono uppercase`} />
            <select
              value={categoryId}
              onChange={(e) => {
                setCategoryId(e.target.value);
                setSubcategory('');
              }}
              className={nestedInputClass}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
            <select value={subcategory} onChange={(e) => setSubcategory(e.target.value)} className={nestedInputClass}>
              <option value="">Subcategory (optional)</option>
              {(activeCategory?.subcategories || []).map((sub) => (
                <option key={sub} value={sub}>{sub}</option>
              ))}
            </select>
            <input
              type="text"
              list="admin-brand-list"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Brand (optional)"
              className={nestedInputClass}
            />
            <datalist id="admin-brand-list">
              {brands.map((b) => (
                <option key={b.id} value={b.name} />
              ))}
            </datalist>
            <input type="number" required min={1} value={priceKES} onChange={(e) => setPriceKES(e.target.value)} placeholder="Price (KES)" className={nestedInputClass} />
            <input type="number" min={0} value={originalPriceKES} onChange={(e) => setOriginalPriceKES(e.target.value)} placeholder="Compare-at / Original Price (KES)" className={nestedInputClass} />
            <input type="number" required min={0} value={stock} onChange={(e) => setStock(e.target.value)} placeholder="Stock Quantity" className={nestedInputClass} />
            <select value={condition} onChange={(e) => setCondition(e.target.value as 'new' | 'refurbished')} className={nestedInputClass}>
              <option value="new">New</option>
              <option value="refurbished">Refurbished</option>
            </select>
            <select value={status} onChange={(e) => setStatus(e.target.value as Product['status'])} className={nestedInputClass}>
              <option value="active">Active</option>
              <option value="pending">Pending Review</option>
              <option value="draft">Draft</option>
              <option value="suspended">Suspended</option>
            </select>
            <input type="number" min={0} value={deliveryFeeKES} onChange={(e) => setDeliveryFeeKES(e.target.value)} placeholder="Delivery Fee KES" className={nestedInputClass} />
            <input type="text" value={variationsText} onChange={(e) => setVariationsText(e.target.value)} placeholder="Variations (Color: Black, White | Size: M, L)" className={`sm:col-span-2 ${nestedInputClass}`} />
            <div className="flex gap-1.5">
              <input type="number" step="any" min={0} value={weightValue} onChange={(e) => setWeightValue(e.target.value)} placeholder="Weight" className={`w-24 ${nestedInputClass}`} />
              <select value={weightUnit} onChange={(e) => setWeightUnit(e.target.value as ProductWeightUnit)} className={`flex-1 ${nestedInputClass}`}>
                {WEIGHT_UNIT_OPTIONS.map((u) => (
                  <option key={u.value} value={u.value}>{u.value}</option>
                ))}
              </select>
            </div>
            <input type="text" value={dimensionsCm} onChange={(e) => setDimensionsCm(e.target.value)} placeholder="Dimensions cm (optional)" className={nestedInputClass} />
            <input type="text" value={shippingInfo} onChange={(e) => setShippingInfo(e.target.value)} placeholder="Shipping & dispatch note" className={`sm:col-span-2 ${nestedInputClass}`} />
          </div>

          <textarea
            rows={2}
            value={specsText}
            onChange={(e) => setSpecsText(e.target.value)}
            placeholder="Specifications (one per line, e.g. Warranty: 12 Months)"
            className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954]"
          />

          <textarea
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Full product description (minimum 10 characters)..."
            className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954]"
          />

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-[12px] font-medium text-slate-700 dark:text-[#B3B3B3]">
                Product Images (URLs separated by line or upload)
              </label>
              <label className="px-2.5 py-1 border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-slate-900 dark:text-white rounded-[6px] text-[12px] cursor-pointer inline-flex items-center gap-1.5">
                <UploadCloud className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
                <input type="file" accept="image/*" onChange={handleImageUpload} className="hidden" />
              </label>
            </div>
            <textarea
              rows={2}
              required
              value={imagesText}
              onChange={(e) => setImagesText(e.target.value)}
              className="w-full p-2 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white text-[12px] font-mono focus:outline-none focus:border-[#1DB954]"
            />
          </div>

          <div className="space-y-2.5 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12px] font-semibold text-slate-900 dark:text-white">Handling &amp; Express Delivery Controls</span>
              <div className="flex flex-wrap items-center gap-3 text-[12px]">
                <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-800 dark:text-white">
                  <input
                    type="checkbox"
                    checked={expressDeliveryEnabled}
                    onChange={(e) => setExpressDeliveryEnabled(e.target.checked)}
                    className="accent-[#1DB954]"
                  />
                  <span>Enable Express Delivery</span>
                </label>
                {expressDeliveryEnabled && (
                  <input
                    type="number"
                    min={0}
                    value={expressDeliveryFeeKES}
                    onChange={(e) => setExpressDeliveryFeeKES(e.target.value)}
                    placeholder="Express Fee KES"
                    className={`w-36 h-8 ${nestedInputClass}`}
                  />
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {HANDLING_TAG_OPTIONS.map((tag) => {
                const active = handlingTags.includes(tag.value);
                return (
                  <label
                    key={tag.value}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] border text-[11.5px] cursor-pointer ${
                      active
                        ? 'border-amber-400 bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 font-semibold'
                        : 'border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-700 dark:text-[#B3B3B3]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() =>
                        setHandlingTags((prev) =>
                          prev.includes(tag.value) ? prev.filter((x) => x !== tag.value) : [...prev, tag.value]
                        )
                      }
                      className="accent-amber-500"
                    />
                    <span>{tag.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap gap-5 text-[12.5px] text-slate-800 dark:text-white">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={isFlashDeal} onChange={(e) => setIsFlashDeal(e.target.checked)} className="accent-[#1DB954]" />
              <span>Flash Deal</span>
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={isFeatured} onChange={(e) => setIsFeatured(e.target.checked)} className="accent-[#1DB954]" />
              <span>Featured Listing</span>
            </label>
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="px-5 py-2 bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold rounded-full">
              {saving ? 'Saving...' : editingId ? 'Update Product' : 'Publish Product'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="px-4 py-2 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-full">
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="divide-y divide-slate-200 dark:divide-white/10 text-[13px]">
        {filteredProducts.map((p) => (
          <div key={p.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={p.images[0] || IMG_SMARTPHONE}
                alt={p.name}
                className="w-10 h-10 rounded-[4px] object-cover border border-slate-200 dark:border-white/10 shrink-0"
              />
              <div className="min-w-0">
                <p className="font-semibold text-slate-900 dark:text-white truncate">{p.name}</p>
                <p className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                  Product #: <span className="font-mono text-slate-800 dark:text-white">{p.id}</span> · {p.sellerName} · SKU <span className="font-mono">{p.sku}</span> · <span className="tabular-nums text-slate-900 dark:text-white">{formatKES(p.priceKES)}</span> · Stock: {p.stock} · Status: <strong className="text-[#15803D] dark:text-[#1DB954] uppercase">{p.status}</strong>
                  {p.expressDeliveryEnabled !== false && p.expressDeliveryFeeKES !== undefined ? ` · Express: ${formatKES(p.expressDeliveryFeeKES)}` : ''}
                  {p.isFlashDeal ? ' · FLASH' : ''}
                  {p.isFeatured ? ' · FEATURED' : ''}
                </p>
                {Array.isArray(p.handlingTags) && p.handlingTags.length > 0 && (
                  <div className="flex flex-wrap gap-1 mt-0.5">
                    {p.handlingTags.map((tag) => (
                      <span key={tag} className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-semibold uppercase">
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {canEdit && (
                <>
                  <button
                    type="button"
                    onClick={() => openEdit(p)}
                    className="px-2.5 py-1 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-[6px] text-[12px] inline-flex items-center gap-1"
                  >
                    <Edit2 className="w-3 h-3" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDoc(doc(db, 'products', p.id), { isFeatured: !p.isFeatured, updatedAt: serverTimestamp() })}
                    className="px-2.5 py-1 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                  >
                    {p.isFeatured ? 'Unfeature' : 'Feature'}
                  </button>
                  <button
                    type="button"
                    onClick={() => updateDoc(doc(db, 'products', p.id), { isFlashDeal: !p.isFlashDeal, updatedAt: serverTimestamp() })}
                    className="px-2.5 py-1 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                  >
                    {p.isFlashDeal ? 'End Flash' : 'Flash Deal'}
                  </button>
                </>
              )}
              {canApprove && (
                <button
                  type="button"
                  onClick={async () => {
                    const nextStatus = p.status === 'active' ? 'suspended' : 'active';
                    await updateDoc(doc(db, 'products', p.id), { status: nextStatus, updatedAt: serverTimestamp() });
                    await logAudit('product_status_change', 'products', p.id, `${p.name} -> ${nextStatus}`, p.status, nextStatus);
                    showToast(`${p.name} marked ${nextStatus}`);
                  }}
                  className="px-2.5 py-1 bg-emerald-50 dark:bg-[#1DB954]/15 border border-emerald-300 dark:border-[#1DB954]/30 text-[#15803D] dark:text-[#1DB954] rounded-[6px] text-[12px] font-semibold"
                >
                  {p.status === 'active' ? 'Suspend' : 'Activate'}
                </button>
              )}
              {canDelete && (
                <button
                  type="button"
                  onClick={async () => {
                    await deleteDoc(doc(db, 'products', p.id));
                    await logAudit('product_deleted', 'products', p.id, `Removed ${p.name}`);
                    showToast(`Removed ${p.name}`);
                  }}
                  className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[12px] inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Remove</span>
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
