import React, { useMemo, useState } from 'react';
import { Award, Edit2, Plus, Tag, Trash2, UploadCloud, Zap } from 'lucide-react';
import { addDoc, collection, deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType, uploadMarketplaceFile } from '../../lib/firebase';
import { Brand, Coupon, Product, Promotion, UserProfile } from '../../types/marketplace';
import { formatKES, slugify } from '../../utils/format';
import { maskEmail } from '../../utils/privacy';
import { IMG_HERO_BANNER } from '../../data/seedCatalog';
import { useConfirmAction } from '../../context/ConfirmActionContext';
import { DocumentsGallery } from '../common/DocumentsGallery';
import { RecommendationsAdminPanel } from './RecommendationsAdminPanel';
import type { AdminAuditFn } from './UsersManagementTab';

interface PromotionsBrandsTabProps {
  promotions: Promotion[];
  coupons: Coupon[];
  brands: Brand[];
  products: Product[];
  users: UserProfile[];
  actorUid: string;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  logAudit: AdminAuditFn;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
}

export function PromotionsBrandsTab({
  promotions,
  coupons,
  brands,
  products,
  users,
  actorUid,
  canCreate,
  canEdit,
  canDelete,
  logAudit,
  showToast,
}: PromotionsBrandsTabProps) {
  const { confirmAction } = useConfirmAction();
  // Banners
  const [editingPromoId, setEditingPromoId] = useState<string | null>(null);
  const [promoTitle, setPromoTitle] = useState('');
  const [promoSub, setPromoSub] = useState('');
  const [promoCtaText, setPromoCtaText] = useState('Shop Now');
  const [promoLink, setPromoLink] = useState('/deals');
  const [promoImg, setPromoImg] = useState(IMG_HERO_BANNER);
  const [promoSort, setPromoSort] = useState('1');
  const [promoActive, setPromoActive] = useState(true);

  // Coupons
  const [editingCouponId, setEditingCouponId] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [couponType, setCouponType] = useState<'percent' | 'fixed'>('percent');
  const [couponVal, setCouponVal] = useState('10');
  const [couponMin, setCouponMin] = useState('2000');
  const [couponActive, setCouponActive] = useState(true);

  // Flash deals quick manager
  const [dealSearch, setDealSearch] = useState('');

  // Brands
  const [editingBrandId, setEditingBrandId] = useState<string | null>(null);
  const [brandName, setBrandName] = useState('');
  const [brandCompany, setBrandCompany] = useState('');
  const [brandCountry, setBrandCountry] = useState('');
  const [brandFocus, setBrandFocus] = useState('');
  const [brandDesc, setBrandDesc] = useState('');
  const [brandLogoUrl, setBrandLogoUrl] = useState('');
  const [brandOwnerId, setBrandOwnerId] = useState('');
  const [brandIsOfficial, setBrandIsOfficial] = useState(true);
  const [brandFeatured, setBrandFeatured] = useState(true);
  const [brandActive, setBrandActive] = useState(true);
  const [brandDocUrls, setBrandDocUrls] = useState<string[]>([]);
  const [brandPhotoUrls, setBrandPhotoUrls] = useState<string[]>([]);
  const [uploadingBrandAsset, setUploadingBrandAsset] = useState(false);

  // Search & filters
  const [promoSearch, setPromoSearch] = useState('');
  const [couponSearch, setCouponSearch] = useState('');
  const [couponStatusFilter, setCouponStatusFilter] = useState<'all' | 'active' | 'disabled'>('all');
  const [brandSearch, setBrandSearch] = useState('');
  const [brandOfficialFilter, setBrandOfficialFilter] = useState<'all' | 'official' | 'standard'>('all');

  const filteredPromos = useMemo(() => {
    const q = promoSearch.trim().toLowerCase();
    if (!q) return promotions;
    return promotions.filter((pr) => `${pr.title} ${pr.subtitle || ''} ${pr.ctaLink}`.toLowerCase().includes(q));
  }, [promotions, promoSearch]);

  const filteredCoupons = useMemo(() => {
    const q = couponSearch.trim().toLowerCase();
    return coupons.filter((c) => {
      if (couponStatusFilter === 'active' && !c.active) return false;
      if (couponStatusFilter === 'disabled' && c.active) return false;
      if (q && !c.code.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [coupons, couponSearch, couponStatusFilter]);

  const filteredBrands = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    return brands.filter((b) => {
      if (brandOfficialFilter === 'official' && b.isOfficial === false) return false;
      if (brandOfficialFilter === 'standard' && b.isOfficial !== false) return false;
      if (q) {
        const hay = `${b.name} ${b.companyName || ''} ${b.country || ''} ${b.categoryFocus || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [brands, brandSearch, brandOfficialFilter]);

  const dealCandidates = useMemo(() => {
    const q = dealSearch.trim().toLowerCase();
    const list = q
      ? products.filter((p) => `${p.name} ${p.sku} ${p.sellerName}`.toLowerCase().includes(q))
      : products;
    return list.slice(0, 12);
  }, [products, dealSearch]);

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';
  const nestedInputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[12.5px] focus:outline-none focus:border-[#1DB954]';

  const resetPromoForm = () => {
    setEditingPromoId(null);
    setPromoTitle('');
    setPromoSub('');
    setPromoCtaText('Shop Now');
    setPromoLink('/deals');
    setPromoImg(IMG_HERO_BANNER);
    setPromoSort(String(promotions.length + 1));
    setPromoActive(true);
  };

  const handleSavePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editingPromoId && !canEdit) return;
    if (!editingPromoId && !canCreate) return;
    const ok = await confirmAction({
      title: editingPromoId ? 'Update Homepage Banner?' : 'Add Homepage Banner?',
      message: `${editingPromoId ? 'Save changes to' : 'Publish new'} promotional banner "${promoTitle.trim()}"?`,
      confirmLabel: editingPromoId ? 'Update Banner' : 'Add Banner',
    });
    if (!ok) return;
    const payload = {
      title: promoTitle.trim(),
      subtitle: promoSub.trim(),
      ctaText: promoCtaText.trim() || 'Shop Now',
      ctaLink: promoLink.trim() || '/deals',
      imageUrl: promoImg.trim() || IMG_HERO_BANNER,
      sortOrder: Math.max(0, Number(promoSort) || 1),
      active: promoActive,
    };
    try {
      if (editingPromoId) {
        await updateDoc(doc(db, 'promotions', editingPromoId), payload);
        await logAudit('update_promotion', 'promotions', editingPromoId, `Updated banner "${payload.title}"`);
        showToast('Banner updated');
      } else {
        await addDoc(collection(db, 'promotions'), payload);
        await logAudit('create_promotion', 'promotions', slugify(payload.title) || 'promo', `Added banner "${payload.title}"`);
        showToast('Banner added');
      }
      resetPromoForm();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'promotions');
    }
  };

  const resetCouponForm = () => {
    setEditingCouponId(null);
    setCouponCode('');
    setCouponType('percent');
    setCouponVal('10');
    setCouponMin('2000');
    setCouponActive(true);
  };

  const handleSaveCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = couponCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (clean.length < 3) {
      showToast('Coupon code must be at least 3 characters', 'error');
      return;
    }
    if (editingCouponId && !canEdit) return;
    if (!editingCouponId && !canCreate) return;
    const ok = await confirmAction({
      title: editingCouponId ? 'Update Coupon?' : 'Create Coupon?',
      message: `${editingCouponId ? 'Save changes to' : 'Create'} coupon code "${clean}"?`,
      confirmLabel: editingCouponId ? 'Update Coupon' : 'Create Coupon',
    });
    if (!ok) return;
    try {
      if (editingCouponId) {
        await updateDoc(doc(db, 'coupons', editingCouponId), {
          discountType: couponType,
          discountValue: Math.max(1, Number(couponVal) || 1),
          minSpendKES: Math.max(0, Number(couponMin) || 0),
          active: couponActive,
        });
        await logAudit('update_coupon', 'coupons', editingCouponId, `Updated coupon ${editingCouponId}`);
        showToast(`Coupon ${editingCouponId} updated`);
      } else {
        await setDoc(doc(db, 'coupons', clean), {
          code: clean,
          discountType: couponType,
          discountValue: Math.max(1, Number(couponVal) || 1),
          minSpendKES: Math.max(0, Number(couponMin) || 0),
          active: couponActive,
          createdAt: serverTimestamp(),
        });
        await logAudit('create_coupon', 'coupons', clean, `Created coupon ${clean}`);
        showToast(`Coupon ${clean} saved`);
      }
      resetCouponForm();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `coupons/${clean}`);
    }
  };

  const resetBrandForm = () => {
    setEditingBrandId(null);
    setBrandName('');
    setBrandCompany('');
    setBrandCountry('');
    setBrandFocus('');
    setBrandDesc('');
    setBrandLogoUrl('');
    setBrandOwnerId('');
    setBrandIsOfficial(true);
    setBrandFeatured(true);
    setBrandActive(true);
    setBrandDocUrls([]);
    setBrandPhotoUrls([]);
  };

  const openEditBrand = (b: Brand) => {
    setEditingBrandId(b.id);
    setBrandName(b.name);
    setBrandCompany(b.companyName || '');
    setBrandCountry(b.country || '');
    setBrandFocus(b.categoryFocus || '');
    setBrandDesc(b.description || '');
    setBrandLogoUrl(b.logoUrl || '');
    setBrandOwnerId(b.ownerId || '');
    setBrandIsOfficial(b.isOfficial !== false);
    setBrandFeatured(Boolean(b.featured));
    setBrandActive(Boolean(b.active));
    setBrandDocUrls(b.documentUrls || []);
    setBrandPhotoUrls(b.photoUrls || []);
  };

  const handleUploadBrandAsset = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'logo' | 'doc' | 'photo'
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBrandAsset(true);
    try {
      const url = await uploadMarketplaceFile(`sellers/${actorUid}`, file);
      if (kind === 'logo') setBrandLogoUrl(url);
      if (kind === 'doc') setBrandDocUrls((p) => [...p, url]);
      if (kind === 'photo') setBrandPhotoUrls((p) => [...p, url]);
      showToast('Brand file uploaded');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingBrandAsset(false);
      e.target.value = '';
    }
  };

  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = slugify(brandName);
    if (!slug) {
      showToast('Enter a valid brand name', 'error');
      return;
    }
    if (editingBrandId && !canEdit) return;
    if (!editingBrandId && !canCreate) return;
    const ok = await confirmAction({
      title: editingBrandId ? 'Update Brand?' : 'Add Official Brand?',
      message: `${editingBrandId ? 'Save changes to' : 'Register'} brand "${brandName.trim()}"?`,
      confirmLabel: editingBrandId ? 'Save Changes' : 'Add Brand',
    });
    if (!ok) return;
    const id = editingBrandId || `brand-${slug}`;
    const payload: Record<string, unknown> = {
      name: brandName.trim(),
      slug,
      companyName: brandCompany.trim(),
      country: brandCountry.trim(),
      categoryFocus: brandFocus.trim(),
      description: brandDesc.trim(),
      logoUrl: brandLogoUrl.trim(),
      isOfficial: brandIsOfficial,
      featured: brandFeatured,
      active: brandActive,
      documentUrls: brandDocUrls,
      photoUrls: brandPhotoUrls,
      updatedAt: serverTimestamp(),
    };
    if (brandOwnerId.trim()) payload.ownerId = brandOwnerId.trim();

    try {
      if (editingBrandId) {
        await updateDoc(doc(db, 'brands', editingBrandId), payload);
        await logAudit('brand_updated', 'brands', editingBrandId, `Updated brand ${brandName.trim()}`);
        showToast(`Updated brand ${brandName.trim()}`);
      } else {
        await setDoc(doc(db, 'brands', id), {
          ...payload,
          documentReviewStatus: brandDocUrls.length || brandPhotoUrls.length ? 'approved' : 'none',
        });
        await logAudit('brand_created', 'brands', id, `Added brand ${brandName.trim()}`);
        showToast(`Brand ${brandName.trim()} saved`);
      }
      resetBrandForm();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `brands/${id}`);
    }
  };

  return (
    <div className="space-y-4 text-[13px]">
      {/* Homepage Banners */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">Homepage Promotional Banners ({filteredPromos.length})</h2>
          <input
            type="text"
            value={promoSearch}
            onChange={(e) => setPromoSearch(e.target.value)}
            placeholder="Search banners..."
            className={`${inputClass} w-44`}
          />
        </div>
        {(canCreate || (editingPromoId && canEdit)) && (
          <form onSubmit={handleSavePromo} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input type="text" required value={promoTitle} onChange={(e) => setPromoTitle(e.target.value)} placeholder="Banner Headline" className={nestedInputClass} />
            <input type="text" value={promoSub} onChange={(e) => setPromoSub(e.target.value)} placeholder="Subtitle" className={nestedInputClass} />
            <input type="text" required value={promoCtaText} onChange={(e) => setPromoCtaText(e.target.value)} placeholder="CTA Button Text" className={nestedInputClass} />
            <input type="text" required value={promoLink} onChange={(e) => setPromoLink(e.target.value)} placeholder="Target Link (/deals)" className={nestedInputClass} />
            <input type="text" required value={promoImg} onChange={(e) => setPromoImg(e.target.value)} placeholder="Image URL" className={nestedInputClass} />
            <div className="flex items-center gap-3">
              <input type="number" min={0} value={promoSort} onChange={(e) => setPromoSort(e.target.value)} placeholder="Sort Order" className={`w-24 ${nestedInputClass}`} />
              <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-800 dark:text-white">
                <input type="checkbox" checked={promoActive} onChange={(e) => setPromoActive(e.target.checked)} className="accent-[#1DB954]" />
                <span>Active</span>
              </label>
            </div>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className="px-4 py-2 bg-[#1DB954] hover:bg-[#1ed760] text-[#000000] font-bold rounded-full">
                {editingPromoId ? 'Update Banner' : 'Add Homepage Banner'}
              </button>
              {editingPromoId && (
                <button type="button" onClick={resetPromoForm} className="px-4 py-2 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-full">
                  Cancel
                </button>
              )}
            </div>
          </form>
        )}
        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {filteredPromos.map((pr) => (
            <div key={pr.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">
                  {pr.title} <span className="text-slate-600 dark:text-[#B3B3B3] font-normal text-[12px]">({pr.ctaLink} · #{pr.sortOrder} · {pr.active ? 'Active' : 'Hidden'})</span>
                </p>
                {pr.subtitle && <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">{pr.subtitle}</p>}
              </div>
              <div className="flex gap-2">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPromoId(pr.id);
                      setPromoTitle(pr.title);
                      setPromoSub(pr.subtitle || '');
                      setPromoCtaText(pr.ctaText);
                      setPromoLink(pr.ctaLink);
                      setPromoImg(pr.imageUrl);
                      setPromoSort(String(pr.sortOrder));
                      setPromoActive(pr.active);
                    }}
                    className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                  >
                    Edit
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Delete Promotional Banner?',
                        message: `Permanently delete banner "${pr.title}"?`,
                        confirmLabel: 'Delete Banner',
                        destructive: true,
                      });
                      if (!ok) return;
                      await deleteDoc(doc(db, 'promotions', pr.id));
                      await logAudit('delete_promotion', 'promotions', pr.id, `Deleted banner "${pr.title}"`, pr.title, 'deleted');
                      showToast('Banner deleted', 'info');
                    }}
                    className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[12px]"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Flash Deals & Offers Manager */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-3 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-500" />
            <span>Flash Deals &amp; Product Offers</span>
          </h2>
          <input
            type="text"
            value={dealSearch}
            onChange={(e) => setDealSearch(e.target.value)}
            placeholder="Find product to feature in deals..."
            className={`${inputClass} w-56`}
          />
        </div>
        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {dealCandidates.map((p) => (
            <div key={p.id} className="py-2 flex flex-wrap justify-between items-center gap-2 text-[12.5px]">
              <div>
                <span className="font-semibold text-slate-900 dark:text-white">{p.name}</span>{' '}
                <span className="text-slate-600 dark:text-[#B3B3B3]">· {formatKES(p.priceKES)}</span>
              </div>
              {canEdit && (
                <button
                  type="button"
                  onClick={async () => {
                    const ok = await confirmAction({
                      title: p.isFlashDeal ? 'Remove From Flash Deals?' : 'Add To Flash Deals?',
                      message: `${p.isFlashDeal ? 'Remove' : 'Feature'} "${p.name}" ${p.isFlashDeal ? 'from' : 'in'} Flash Deals?`,
                      confirmLabel: p.isFlashDeal ? 'Remove' : 'Feature',
                    });
                    if (!ok) return;
                    await updateDoc(doc(db, 'products', p.id), {
                      isFlashDeal: !p.isFlashDeal,
                      updatedAt: serverTimestamp(),
                    });
                    showToast(`${p.name} ${!p.isFlashDeal ? 'added to' : 'removed from'} Flash Deals`);
                  }}
                  className={`px-3 py-1 rounded-[6px] text-[12px] font-semibold ${
                    p.isFlashDeal
                      ? 'bg-[#1DB954] text-black'
                      : 'border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] text-slate-800 dark:text-white'
                  }`}
                >
                  {p.isFlashDeal ? 'Active Flash Deal' : 'Add to Flash Deals'}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Coupons */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Marketplace Coupons &amp; Offers ({filteredCoupons.length})</span>
          </h2>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={couponSearch}
              onChange={(e) => setCouponSearch(e.target.value)}
              placeholder="Search coupon code..."
              className={`${inputClass} w-40`}
            />
            <select
              value={couponStatusFilter}
              onChange={(e) => setCouponStatusFilter(e.target.value as typeof couponStatusFilter)}
              className={inputClass}
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="disabled">Disabled</option>
            </select>
          </div>
        </div>
        {(canCreate || (editingCouponId && canEdit)) && (
          <form onSubmit={handleSaveCoupon} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2.5">
            <input
              type="text"
              required
              disabled={Boolean(editingCouponId)}
              value={couponCode}
              onChange={(e) => setCouponCode(e.target.value)}
              placeholder="Code (e.g. SAVE15)"
              className={`${nestedInputClass} uppercase font-mono`}
            />
            <select value={couponType} onChange={(e) => setCouponType(e.target.value as 'percent' | 'fixed')} className={nestedInputClass}>
              <option value="percent">Percent (%)</option>
              <option value="fixed">Fixed (KES)</option>
            </select>
            <input type="number" required min={1} value={couponVal} onChange={(e) => setCouponVal(e.target.value)} placeholder="Value" className={nestedInputClass} />
            <input type="number" required min={0} value={couponMin} onChange={(e) => setCouponMin(e.target.value)} placeholder="Min Spend KES" className={nestedInputClass} />
            <div className="sm:col-span-4 flex flex-wrap items-center justify-between gap-2">
              <label className="inline-flex items-center gap-1.5 text-[12px] text-slate-800 dark:text-white">
                <input type="checkbox" checked={couponActive} onChange={(e) => setCouponActive(e.target.checked)} className="accent-[#1DB954]" />
                <span>Active Coupon</span>
              </label>
              <div className="flex gap-2">
                {editingCouponId && (
                  <button type="button" onClick={resetCouponForm} className="px-4 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-full">
                    Cancel
                  </button>
                )}
                <button type="submit" className="px-5 py-1.5 bg-[#1DB954] hover:bg-[#1ed760] text-[#000000] font-bold rounded-full">
                  {editingCouponId ? 'Update Coupon' : 'Create Coupon'}
                </button>
              </div>
            </div>
          </form>
        )}
        <div className="divide-y divide-slate-200 dark:divide-white/10">
          {filteredCoupons.map((c) => (
            <div key={c.id} className="py-2.5 flex flex-wrap justify-between items-center gap-2">
              <div>
                <span className="font-mono font-bold text-slate-900 dark:text-white">{c.code}</span>{' '}
                <span className="text-slate-600 dark:text-[#B3B3B3]">
                  ({c.discountType === 'percent' ? `${c.discountValue}%` : formatKES(c.discountValue)} off · min {formatKES(c.minSpendKES)} · {c.active ? 'Active' : 'Disabled'})
                </span>
              </div>
              <div className="flex gap-2">
                {canEdit && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCouponId(c.id);
                        setCouponCode(c.code);
                        setCouponType(c.discountType);
                        setCouponVal(String(c.discountValue));
                        setCouponMin(String(c.minSpendKES));
                        setCouponActive(c.active);
                      }}
                      className="px-2.5 py-1 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: c.active ? 'Disable Coupon?' : 'Activate Coupon?',
                          message: `${c.active ? 'Disable' : 'Activate'} coupon code ${c.code}?`,
                          confirmLabel: c.active ? 'Disable' : 'Activate',
                          destructive: c.active,
                        });
                        if (!ok) return;
                        await updateDoc(doc(db, 'coupons', c.id), { active: !c.active });
                        showToast(`Coupon ${c.code} ${c.active ? 'disabled' : 'activated'}`);
                      }}
                      className="px-2.5 py-1 bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-[6px] text-[12px]"
                    >
                      {c.active ? 'Disable' : 'Activate'}
                    </button>
                  </>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: 'Delete Coupon?',
                        message: `Permanently delete coupon code ${c.code}?`,
                        confirmLabel: 'Delete Coupon',
                        destructive: true,
                      });
                      if (!ok) return;
                      await deleteDoc(doc(db, 'coupons', c.id));
                      await logAudit('delete_coupon', 'coupons', c.id, `Deleted coupon ${c.code}`, c.code, 'deleted');
                      showToast(`Coupon ${c.code} deleted`, 'info');
                    }}
                    className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[12px]"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Official Brands & Companies CRUD + Official Documents */}
      <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 space-y-4 shadow-xs dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <span>Official Brands &amp; Companies ({filteredBrands.length})</span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={brandSearch}
              onChange={(e) => setBrandSearch(e.target.value)}
              placeholder="Search brand, company..."
              className={`${inputClass} w-44`}
            />
            <select
              value={brandOfficialFilter}
              onChange={(e) => setBrandOfficialFilter(e.target.value as typeof brandOfficialFilter)}
              className={inputClass}
            >
              <option value="all">All Brands</option>
              <option value="official">Official Only</option>
              <option value="standard">Non-Official</option>
            </select>
            {editingBrandId && (
              <button type="button" onClick={resetBrandForm} className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">
                + New Brand
              </button>
            )}
          </div>
        </div>

        {(canCreate || (editingBrandId && canEdit)) && (
          <form onSubmit={handleSaveBrand} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3.5 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              <input type="text" required value={brandName} onChange={(e) => setBrandName(e.target.value)} placeholder="Brand Name (e.g. Samsung)" className={nestedInputClass} />
              <input type="text" value={brandCompany} onChange={(e) => setBrandCompany(e.target.value)} placeholder="Registered Company Name" className={nestedInputClass} />
              <input type="text" value={brandCountry} onChange={(e) => setBrandCountry(e.target.value)} placeholder="Country / HQ" className={nestedInputClass} />
              <input type="text" value={brandFocus} onChange={(e) => setBrandFocus(e.target.value)} placeholder="Category Focus (e.g. Electronics)" className={nestedInputClass} />
              <select value={brandOwnerId} onChange={(e) => setBrandOwnerId(e.target.value)} className={nestedInputClass}>
                <option value="">Assign Brand Manager (optional)</option>
                {users.map((u) => (
                  <option key={u.uid} value={u.uid}>{u.displayName} ({maskEmail(u.email)})</option>
                ))}
              </select>
              <div className="flex items-center gap-1.5">
                <input type="text" value={brandLogoUrl} onChange={(e) => setBrandLogoUrl(e.target.value)} placeholder="Logo URL (optional)" className={`flex-1 ${nestedInputClass}`} />
                <label className="px-2.5 h-9 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-800 dark:text-white rounded-[6px] inline-flex items-center gap-1 cursor-pointer text-[11.5px]">
                  <UploadCloud className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                  <span>Logo</span>
                  <input type="file" accept="image/*" onChange={(e) => handleUploadBrandAsset(e, 'logo')} className="hidden" />
                </label>
              </div>
            </div>
            <textarea
              rows={2}
              value={brandDesc}
              onChange={(e) => setBrandDesc(e.target.value)}
              placeholder="Company & official brand description..."
              className="w-full p-2.5 border border-slate-200 dark:border-white/10 rounded-[6px] bg-white dark:bg-[#181818] text-slate-900 dark:text-white focus:outline-none focus:border-[#1DB954]"
            />

            <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-slate-800 dark:text-white">Brand Authorization Documents &amp; Photos</span>
                <div className="flex flex-wrap gap-2">
                  <label className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] rounded-[6px] text-[11.5px] cursor-pointer inline-flex items-center gap-1">
                    <UploadCloud className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>{uploadingBrandAsset ? 'Uploading...' : 'Add Document'}</span>
                    <input type="file" accept="image/*,application/pdf" onChange={(e) => handleUploadBrandAsset(e, 'doc')} className="hidden" />
                  </label>
                  <label className="px-2.5 py-1 border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#242424] rounded-[6px] text-[11.5px] cursor-pointer inline-flex items-center gap-1">
                    <UploadCloud className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
                    <span>{uploadingBrandAsset ? 'Uploading...' : 'Add Photo'}</span>
                    <input type="file" accept="image/*" onChange={(e) => handleUploadBrandAsset(e, 'photo')} className="hidden" />
                  </label>
                </div>
              </div>
              <DocumentsGallery
                documentUrls={brandDocUrls}
                photoUrls={brandPhotoUrls}
                compact
                onRemoveDoc={(url) => setBrandDocUrls((p) => p.filter((x) => x !== url))}
                onRemovePhoto={(url) => setBrandPhotoUrls((p) => p.filter((x) => x !== url))}
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-4 text-[12px] text-slate-800 dark:text-white">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={brandIsOfficial} onChange={(e) => setBrandIsOfficial(e.target.checked)} className="accent-[#1DB954]" />
                  <span>Official Brand Badge</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={brandFeatured} onChange={(e) => setBrandFeatured(e.target.checked)} className="accent-[#1DB954]" />
                  <span>Featured on Homepage</span>
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input type="checkbox" checked={brandActive} onChange={(e) => setBrandActive(e.target.checked)} className="accent-[#1DB954]" />
                  <span>Active</span>
                </label>
              </div>
              <div className="flex gap-2">
                {editingBrandId && (
                  <button type="button" onClick={resetBrandForm} className="px-4 py-1.5 border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] text-slate-600 dark:text-[#B3B3B3] rounded-full">
                    Cancel
                  </button>
                )}
                <button type="submit" className="px-5 py-1.5 bg-[#1DB954] text-black font-bold rounded-full inline-flex items-center gap-1">
                  <Plus className="w-3.5 h-3.5" />
                  <span>{editingBrandId ? 'Save Brand Changes' : 'Add Official Brand'}</span>
                </button>
              </div>
            </div>
          </form>
        )}

        <div className="space-y-2.5">
          {filteredBrands.map((b) => (
            <div key={b.id} className="bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 rounded-[8px] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">{b.name}</span>
                    {b.companyName && <span className="text-[12px] text-slate-600 dark:text-[#B3B3B3]">· {b.companyName}</span>}
                    {b.isOfficial !== false && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-bold bg-purple-50 dark:bg-purple-500/15 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-500/30">
                        <Award className="w-3 h-3" />
                        <span>Official</span>
                      </span>
                    )}
                    {b.documentReviewStatus && b.documentReviewStatus !== 'none' && (
                      <span className="px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30">
                        Docs: {b.documentReviewStatus}
                      </span>
                    )}
                  </div>
                  <p className="text-[11.5px] text-slate-600 dark:text-[#B3B3B3]">
                    {[b.country, b.categoryFocus, b.active ? 'Active' : 'Inactive', b.featured ? 'Featured' : 'Standard'].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditBrand(b)}
                        className="px-2.5 py-1 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white rounded-[6px] text-[12px] inline-flex items-center gap-1"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const makeOfficial = b.isOfficial === false;
                          const ok = await confirmAction({
                            title: makeOfficial ? 'Mark Brand Official?' : 'Remove Official Badge?',
                            message: `${makeOfficial ? 'Grant Official Brand badge to' : 'Remove Official Brand badge from'} ${b.name}?`,
                            confirmLabel: makeOfficial ? 'Mark Official' : 'Remove Official',
                            destructive: !makeOfficial,
                          });
                          if (!ok) return;
                          await updateDoc(doc(db, 'brands', b.id), {
                            isOfficial: makeOfficial,
                            updatedAt: serverTimestamp(),
                          });
                          showToast(`${b.name} ${makeOfficial ? 'marked official' : 'official status removed'}`);
                        }}
                        className="px-2.5 py-1 border border-purple-300 dark:border-purple-500/40 text-purple-700 dark:text-purple-300 rounded-[6px] text-[12px]"
                      >
                        {b.isOfficial !== false ? 'Remove Official' : 'Mark Official'}
                      </button>
                    </>
                  )}
                  {canDelete && (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmAction({
                          title: 'Delete Brand?',
                          message: `Permanently delete brand "${b.name}"?`,
                          confirmLabel: 'Delete Brand',
                          destructive: true,
                        });
                        if (!ok) return;
                        await deleteDoc(doc(db, 'brands', b.id));
                        await logAudit('brand_deleted', 'brands', b.id, `Deleted brand ${b.name}`, b.name, 'deleted');
                        showToast(`Deleted brand ${b.name}`, 'info');
                      }}
                      className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[12px] inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>

              {Boolean(b.documentUrls?.length || b.photoUrls?.length) && (
                <div className="bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[6px] p-2.5 space-y-2">
                  <DocumentsGallery
                    documentUrls={b.documentUrls}
                    photoUrls={b.photoUrls}
                    compact
                  />
                  {canEdit && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: 'Approve Brand Documents?',
                            message: `Approve authorization documents for "${b.name}"?`,
                            confirmLabel: 'Approve Docs',
                          });
                          if (!ok) return;
                          await updateDoc(doc(db, 'brands', b.id), { documentReviewStatus: 'approved', updatedAt: serverTimestamp() });
                          showToast(`Approved documents for ${b.name}`);
                        }}
                        className="px-2.5 py-1 bg-emerald-50 dark:bg-[#1DB954]/15 border border-emerald-300 dark:border-[#1DB954]/30 text-[#15803D] dark:text-[#1DB954] rounded-[6px] text-[11.5px] font-semibold"
                      >
                        Approve Brand Docs
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirmAction({
                            title: 'Reject Brand Documents?',
                            message: `Reject authorization documents for "${b.name}"?`,
                            confirmLabel: 'Reject Docs',
                            destructive: true,
                          });
                          if (!ok) return;
                          await updateDoc(doc(db, 'brands', b.id), { documentReviewStatus: 'rejected', updatedAt: serverTimestamp() });
                          showToast(`Rejected documents for ${b.name}`, 'info');
                        }}
                        className="px-2.5 py-1 border border-red-300 dark:border-red-500/30 text-red-600 dark:text-red-400 rounded-[6px] text-[11.5px]"
                      >
                        Reject Brand Docs
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <RecommendationsAdminPanel
        products={products}
        canEdit={canEdit}
        showToast={showToast}
      />
    </div>
  );
}
