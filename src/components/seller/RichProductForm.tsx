import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ImagePlus,
  Layers,
  ListChecks,
  Package,
  Plus,
  RefreshCw,
  Scale,
  Sparkles,
  Tag,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import {
  Brand,
  Category,
  HandlingTag,
  Product,
  ProductVariation,
  ProductWeightUnit,
} from '../../types/marketplace';
import {
  convertWeightToKg,
  getCategoryUploadTemplate,
  WEIGHT_UNIT_OPTIONS,
} from '../../data/categoryTemplates';
import { uploadMarketplaceFile } from '../../lib/firebase';
import { ImageEditorModal } from '../common/ImageEditorModal';
import { DELIVERY_COUNTIES, slugify } from '../../utils/format';

export const HANDLING_TAG_OPTIONS: Array<{ value: HandlingTag; label: string }> = [
  { value: 'bulky', label: 'Bulky' },
  { value: 'fragile', label: 'Fragile' },
  { value: 'heavy', label: 'Heavy' },
  { value: 'oversized', label: 'Oversized' },
  { value: 'perishable', label: 'Perishable' },
  { value: 'liquid', label: 'Liquid' },
];

export interface RichProductSavePayload {
  name: string;
  slug: string;
  sku: string;
  categoryId: string;
  subcategory: string;
  brand: string;
  description: string;
  specs: Record<string, string>;
  categoryAttributes: Record<string, string>;
  priceKES: number;
  originalPriceKES: number;
  discountPercent: number;
  stock: number;
  images: string[];
  variations: ProductVariation[];
  weightValue: number;
  weightUnit: ProductWeightUnit;
  weightKg: number;
  dimensionsCm: string;
  shippingInfo: string;
  handlingTags: HandlingTag[];
  expressDeliveryEnabled: boolean;
  expressDeliveryFeeKES: number;
  condition: 'new' | 'refurbished';
  freeDelivery: boolean;
  deliveryFeeKES: number;
  deliveryLocations: string[];
  isFlashDeal: boolean;
  status: 'active' | 'draft';
}

interface RichProductFormProps {
  sellerId: string;
  categories: Category[];
  brands: Brand[];
  editingProduct: Product | null;
  onSave: (payload: RichProductSavePayload) => Promise<void>;
  onCancel: () => void;
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
}

interface SpecRow {
  id: string;
  key: string;
  value: string;
}

function makeRowId(): string {
  return `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function RichProductForm({
  sellerId,
  categories,
  brands,
  editingProduct,
  onSave,
  onCancel,
  onNotify,
}: RichProductFormProps) {
  const defaultCategoryId = categories[0]?.id || 'phones-tablets';

  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState(defaultCategoryId);
  const [subcategory, setSubcategory] = useState('');
  const [brand, setBrand] = useState('');
  const [condition, setCondition] = useState<'new' | 'refurbished'>('new');
  const [status, setStatus] = useState<'active' | 'draft'>('active');

  const [images, setImages] = useState<string[]>([]);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [uploadingImages, setUploadingImages] = useState(false);

  const [priceKES, setPriceKES] = useState('');
  const [originalPriceKES, setOriginalPriceKES] = useState('');
  const [stock, setStock] = useState('10');
  const [isFlashDeal, setIsFlashDeal] = useState(false);

  const [categoryAttributes, setCategoryAttributes] = useState<Record<string, string>>({});
  const [specRows, setSpecRows] = useState<SpecRow[]>([]);

  const [variations, setVariations] = useState<ProductVariation[]>([]);
  const [optionInputs, setOptionInputs] = useState<Record<number, string>>({});

  const [weightValue, setWeightValue] = useState('0.5');
  const [weightUnit, setWeightUnit] = useState<ProductWeightUnit>('kg');
  const [dimensionsCm, setDimensionsCm] = useState('');
  const [deliveryFeeKES, setDeliveryFeeKES] = useState('250');
  const [expressDeliveryEnabled, setExpressDeliveryEnabled] = useState(true);
  const [expressDeliveryFeeKES, setExpressDeliveryFeeKES] = useState('550');
  const [handlingTags, setHandlingTags] = useState<HandlingTag[]>([]);
  const [deliveryLocations, setDeliveryLocations] = useState<string[]>(['Nairobi']);
  const [shippingInfo, setShippingInfo] = useState('Same-day Nairobi dispatch · 1–3 days countrywide');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [cropQueue, setCropQueue] = useState<File[]>([]);

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === categoryId),
    [categories, categoryId]
  );

  const template = useMemo(
    () => getCategoryUploadTemplate(categoryId, selectedCategory?.name),
    [categoryId, selectedCategory?.name]
  );

  // Hydrate form cleanly on create vs edit
  useEffect(() => {
    if (editingProduct) {
      setName(editingProduct.name || '');
      setSku(editingProduct.sku || '');
      const catId = editingProduct.categoryId || defaultCategoryId;
      setCategoryId(catId);
      setSubcategory(editingProduct.subcategory || '');
      setBrand(editingProduct.brand || '');
      setCondition(editingProduct.condition || 'new');
      setStatus(editingProduct.status === 'draft' ? 'draft' : 'active');
      setImages(editingProduct.images || []);
      setPriceKES(String(editingProduct.priceKES || ''));
      setOriginalPriceKES(
        editingProduct.originalPriceKES && editingProduct.originalPriceKES > 0
          ? String(editingProduct.originalPriceKES)
          : ''
      );
      setStock(String(editingProduct.stock ?? 0));
      setIsFlashDeal(Boolean(editingProduct.isFlashDeal));

      const catTpl = getCategoryUploadTemplate(catId);
      const templateKeys = new Set(catTpl.categoryFields.map((f) => f.key));
      const existingAttrs: Record<string, string> = { ...(editingProduct.categoryAttributes || {}) };
      const customSpecs: SpecRow[] = [];

      Object.entries(editingProduct.specs || {}).forEach(([k, v]) => {
        if (templateKeys.has(k) && !existingAttrs[k]) {
          existingAttrs[k] = String(v);
        } else {
          customSpecs.push({ id: makeRowId(), key: k, value: String(v) });
        }
      });

      setCategoryAttributes(existingAttrs);
      setSpecRows(customSpecs);
      setVariations(
        (editingProduct.variations || []).map((v) => ({
          name: v.name,
          options: [...v.options],
        }))
      );

      if (editingProduct.weightValue && editingProduct.weightUnit) {
        setWeightValue(String(editingProduct.weightValue));
        setWeightUnit(editingProduct.weightUnit);
      } else if (editingProduct.weightKg && editingProduct.weightKg > 0) {
        setWeightValue(String(editingProduct.weightKg));
        setWeightUnit('kg');
      } else {
        setWeightValue('0.5');
        setWeightUnit(catTpl.defaultWeightUnit);
      }

      setDimensionsCm(editingProduct.dimensionsCm || '');
      setDeliveryFeeKES(String(editingProduct.deliveryFeeKES ?? 250));
      setExpressDeliveryEnabled(editingProduct.expressDeliveryEnabled !== false);
      setExpressDeliveryFeeKES(String(editingProduct.expressDeliveryFeeKES ?? 550));
      setHandlingTags(editingProduct.handlingTags || []);
      setDeliveryLocations(
        editingProduct.deliveryLocations && editingProduct.deliveryLocations.length > 0
          ? editingProduct.deliveryLocations
          : ['Nairobi']
      );
      setShippingInfo(
        editingProduct.shippingInfo || 'Same-day Nairobi dispatch · 1–3 days countrywide'
      );
      setDescription(editingProduct.description || '');
    } else {
      setName('');
      setSku(`ADB-${Math.floor(10000 + Math.random() * 89999)}`);
      setCategoryId(defaultCategoryId);
      setSubcategory('');
      setBrand('');
      setCondition('new');
      setStatus('active');
      setImages([]);
      setPriceKES('');
      setOriginalPriceKES('');
      setStock('10');
      setIsFlashDeal(false);
      setCategoryAttributes({});
      setSpecRows([]);
      setVariations([]);
      const initTpl = getCategoryUploadTemplate(defaultCategoryId);
      setWeightValue('1');
      setWeightUnit(initTpl.defaultWeightUnit);
      setDimensionsCm('');
      setDeliveryFeeKES('250');
      setExpressDeliveryEnabled(true);
      setExpressDeliveryFeeKES('550');
      setHandlingTags([]);
      setDeliveryLocations(['Nairobi']);
      setShippingInfo('Same-day Nairobi dispatch · 1–3 days countrywide');
      setDescription('');
    }
  }, [editingProduct, defaultCategoryId]);

  const handleCategoryChange = (nextCategoryId: string) => {
    setCategoryId(nextCategoryId);
    setSubcategory('');
    const nextCat = categories.find((c) => c.id === nextCategoryId);
    const nextTpl = getCategoryUploadTemplate(nextCategoryId, nextCat?.name);
    if (!editingProduct) {
      setWeightUnit(nextTpl.defaultWeightUnit);
    }
  };

  const uploadSingleProductImage = async (file: File) => {
    setUploadingImages(true);
    try {
      const url = await uploadMarketplaceFile(`products/${sellerId}`, file);
      setImages((prev) => [...prev, url].slice(0, 8));
      onNotify('Photo uploaded (≤1 MB)');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Upload failed', 'error');
    } finally {
      setUploadingImages(false);
    }
  };

  const handleUploadFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = Math.max(0, 8 - images.length);
    if (remainingSlots === 0) {
      onNotify('Max 8 photos reached.', 'error');
      return;
    }
    const picked = Array.from(files).slice(0, remainingSlots);
    setCropQueue(picked);
  };

  const advanceCropQueue = () => {
    setCropQueue((prev) => prev.slice(1));
  };

  const handleAddImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    if (images.length >= 8) {
      onNotify('Maximum of 8 product images allowed.', 'error');
      return;
    }
    if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('/')) {
      onNotify('Enter a valid image URL starting with https:// or /', 'error');
      return;
    }
    if (!images.includes(trimmed)) {
      setImages((prev) => [...prev, trimmed]);
    }
    setImageUrlInput('');
  };

  const setPrimaryImage = (idx: number) => {
    if (idx === 0 || idx >= images.length) return;
    setImages((prev) => {
      const next = [...prev];
      const [picked] = next.splice(idx, 1);
      return [picked, ...next];
    });
  };

  const handleAddVariationPreset = (preset: ProductVariation) => {
    setVariations((prev) => {
      const exists = prev.some((v) => v.name.toLowerCase() === preset.name.toLowerCase());
      if (exists) return prev;
      return [...prev, { name: preset.name, options: [...preset.options] }];
    });
  };

  const handleAddCustomVariation = () => {
    setVariations((prev) => [...prev, { name: 'Option', options: [] }]);
  };

  const handleAddVariationOption = (groupIndex: number) => {
    const raw = (optionInputs[groupIndex] || '').trim();
    if (!raw) return;
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    setVariations((prev) =>
      prev.map((grp, idx) =>
        idx === groupIndex
          ? { ...grp, options: Array.from(new Set([...grp.options, ...parts])).slice(0, 20) }
          : grp
      )
    );
    setOptionInputs((prev) => ({ ...prev, [groupIndex]: '' }));
  };

  const handleAddSpecRow = (suggestedKey?: string) => {
    if (suggestedKey && specRows.some((r) => r.key.toLowerCase() === suggestedKey.toLowerCase())) {
      return;
    }
    setSpecRows((prev) => [...prev, { id: makeRowId(), key: suggestedKey || '', value: '' }]);
  };

  const toggleLocation = (loc: string) => {
    setDeliveryLocations((prev) =>
      prev.includes(loc) ? prev.filter((item) => item !== loc) : [...prev, loc].slice(0, 15)
    );
  };

  const insertDescriptionSnippet = (snippetType: 'highlights' | 'box' | 'care') => {
    const snippets: Record<typeof snippetType, string> = {
      highlights:
        '\n\nKey Highlights:\n• Premium authentic quality\n• Tested & inspected before dispatch\n• Reliable local warranty support',
      box: "\n\nWhat's in the Box:\n• 1x Main Product\n• 1x User Guide & Warranty Card",
      care: '\n\nUsage & Care:\n• Follow included manufacturer instructions\n• Store in a clean, dry environment',
    };
    setDescription((prev) => `${prev.trim()}${snippets[snippetType]}`.trim());
  };

  const priceNum = Number(priceKES) || 0;
  const origNum = Number(originalPriceKES) || 0;
  const previewDiscount =
    origNum > priceNum && priceNum > 0
      ? Math.min(95, Math.round(((origNum - priceNum) / origNum) * 100))
      : 0;

  const weightNumeric = Math.max(0, Number(weightValue) || 0);
  const computedWeightKg = convertWeightToKg(weightNumeric, weightUnit);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 3) {
      onNotify('Product name must be at least 3 characters.', 'error');
      return;
    }
    if (description.trim().length < 10) {
      onNotify('Please write a product description of at least 10 characters.', 'error');
      return;
    }
    if (priceNum <= 0) {
      onNotify('Please enter a valid selling price in KES.', 'error');
      return;
    }
    if (images.length === 0) {
      onNotify('Please upload or add at least 1 product image.', 'error');
      return;
    }

    const cleanedCategoryAttrs: Record<string, string> = {};
    Object.entries(categoryAttributes).forEach(([k, v]) => {
      const trimmedVal = String(v || '').trim();
      if (trimmedVal) cleanedCategoryAttrs[k] = trimmedVal.slice(0, 180);
    });

    const mergedSpecs: Record<string, string> = { ...cleanedCategoryAttrs };
    specRows.forEach((row) => {
      const k = row.key.trim();
      const v = row.value.trim();
      if (k && v) {
        mergedSpecs[k.slice(0, 80)] = v.slice(0, 200);
      }
    });

    const cleanedVariations = variations
      .map((v) => ({
        name: v.name.trim(),
        options: v.options.map((o) => o.trim()).filter(Boolean),
      }))
      .filter((v) => v.name && v.options.length > 0)
      .slice(0, 12);

    const slugBase = slugify(name.trim());
    const finalSlug = editingProduct?.slug
      ? editingProduct.slug
      : `${slugBase}-${Date.now().toString(36).slice(-4)}`.slice(0, 190);

    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        slug: finalSlug,
        sku: (sku.trim() || `ADB-${Date.now().toString(36).toUpperCase()}`).slice(0, 64),
        categoryId,
        subcategory: subcategory.trim(),
        brand: brand.trim(),
        description: description.trim(),
        specs: mergedSpecs,
        categoryAttributes: cleanedCategoryAttrs,
        priceKES: priceNum,
        originalPriceKES: origNum > priceNum ? origNum : 0,
        discountPercent: previewDiscount,
        stock: Math.max(0, Number(stock) || 0),
        images: images.slice(0, 8),
        variations: cleanedVariations,
        weightValue: weightNumeric,
        weightUnit,
        weightKg: computedWeightKg,
        dimensionsCm: dimensionsCm.trim().slice(0, 80),
        shippingInfo: shippingInfo.trim().slice(0, 300),
        handlingTags,
        expressDeliveryEnabled,
        expressDeliveryFeeKES: expressDeliveryEnabled
          ? Math.max(0, Number(expressDeliveryFeeKES) || 0)
          : 0,
        condition,
        freeDelivery: false,
        deliveryFeeKES: Math.max(0, Number(deliveryFeeKES) || 0),
        deliveryLocations: deliveryLocations.length > 0 ? deliveryLocations : ['Nairobi'],
        isFlashDeal,
        status,
      });
    } finally {
      setSaving(false);
    }
  };

  const inputClass =
    'h-9 px-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#1DB954]';
  const sectionClass =
    'bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 sm:p-5 space-y-4 shadow-xs dark:shadow-none';

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-[13px]">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/10 rounded-[8px] p-4 shadow-xs dark:shadow-none">
        <div>
          <h2 className="text-[16px] font-bold text-slate-900 dark:text-white">
            {editingProduct ? `Edit Product: ${editingProduct.name}` : 'Publish New Product Listing'}
          </h2>
          <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
            Fields below adapt automatically based on the selected product category.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[6px] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-[#D4D4D4] hover:bg-slate-100 dark:hover:bg-[#242424] font-semibold text-[12px]"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Inventory</span>
        </button>
      </div>

      {/* 1. Category & Core Identity */}
      <section className={sectionClass}>
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
          <Package className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">1. Category &amp; Core Identity</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Product Category *
            </label>
            <select
              value={categoryId}
              onChange={(e) => handleCategoryChange(e.target.value)}
              className={`w-full ${inputClass}`}
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Subcategory
            </label>
            {selectedCategory?.subcategories?.length ? (
              <select
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                className={`w-full ${inputClass}`}
              >
                <option value="">Select subcategory...</option>
                {selectedCategory.subcategories.map((sub) => (
                  <option key={sub} value={sub}>
                    {sub}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type="text"
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                placeholder="e.g. Accessories"
                className={`w-full ${inputClass}`}
              />
            )}
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Brand / Maker
            </label>
            <input
              type="text"
              list="adbay-brand-suggestions"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g. Samsung, Nike, Generic"
              className={`w-full ${inputClass}`}
            />
            <datalist id="adbay-brand-suggestions">
              {brands.map((b) => (
                <option key={b.id} value={b.name} />
              ))}
            </datalist>
          </div>

          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Product Title *
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={180}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Clear, descriptive product title (e.g. Galaxy A55 5G 256GB Dual SIM)"
              className={`w-full ${inputClass}`}
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              SKU Code *
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                required
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="ADB-12345"
                className={`flex-1 min-w-0 font-mono ${inputClass}`}
              />
              <button
                type="button"
                title="Generate SKU"
                onClick={() =>
                  setSku(
                    `${(categoryId || 'ADB').slice(0, 3).toUpperCase()}-${Math.floor(10000 + Math.random() * 89999)}`
                  )
                }
                className="px-2.5 h-9 rounded-[6px] border border-slate-200 dark:border-white/10 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] text-slate-700 dark:text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Condition
            </label>
            <select
              value={condition}
              onChange={(e) => setCondition(e.target.value as 'new' | 'refurbished')}
              className={`w-full ${inputClass}`}
            >
              <option value="new">Brand New</option>
              <option value="refurbished">Refurbished / Certified</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Listing Visibility
            </label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'active' | 'draft')}
              className={`w-full ${inputClass}`}
            >
              <option value="active">Active (Published to Storefront)</option>
              <option value="draft">Draft (Hidden)</option>
            </select>
          </div>
        </div>
      </section>

      {/* 2. Product Images Gallery */}
      <section className={sectionClass}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <ImagePlus className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">
              2. Product Photos ({images.length}/8)
            </h3>
          </div>
          <label className="inline-flex items-center gap-1 h-[30px] px-2.5 bg-[#1DB954] hover:bg-[#1ED760] text-black rounded-[6px] cursor-pointer text-[12px] font-bold">
            <Upload className="w-3.5 h-3.5" />
            <span>{uploadingImages ? 'Uploading...' : 'Upload'}</span>
            <input
              type="file"
              multiple
              accept="image/*"
              disabled={uploadingImages}
              className="hidden"
              onChange={(e) => {
                handleUploadFiles(e.target.files);
                e.currentTarget.value = '';
              }}
            />
          </label>
        </div>

        <div className="flex gap-1.5">
          <input
            type="text"
            value={imageUrlInput}
            onChange={(e) => setImageUrlInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddImageUrl();
              }
            }}
            placeholder="Paste image URL (https://...)"
            className={`flex-1 ${inputClass}`}
          />
          <button
            type="button"
            onClick={handleAddImageUrl}
            className="px-2.5 h-[32px] rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] text-[12px] font-semibold text-slate-800 dark:text-white cursor-pointer"
          >
            Add
          </button>
        </div>

        {images.length === 0 ? (
          <div className="p-4 border border-dashed border-slate-300 dark:border-white/15 rounded-[8px] text-center text-slate-500 dark:text-[#B3B3B3] text-[12px]">
            Upload photos — crop &amp; auto-optimize (≤1 MB each).
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {images.map((url, idx) => (
              <div
                key={`${url}_${idx}`}
                className={`relative rounded-[8px] border overflow-hidden bg-slate-100 dark:bg-[#242424] ${
                  idx === 0
                    ? 'border-[#1DB954] ring-1 ring-[#1DB954]'
                    : 'border-slate-200 dark:border-white/10'
                }`}
              >
                <img src={url} alt={`Product photo ${idx + 1}`} className="w-full h-28 object-cover" />
                {idx === 0 && (
                  <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-[#1DB954] text-black text-[10px] font-bold">
                    Main
                  </span>
                )}
                <div className="p-1.5 flex items-center justify-between gap-1 bg-white/95 dark:bg-[#181818]/95 border-t border-slate-200 dark:border-white/10">
                  {idx !== 0 ? (
                    <button
                      type="button"
                      onClick={() => setPrimaryImage(idx)}
                      className="text-[11px] font-semibold text-[#15803D] dark:text-[#1DB954] hover:underline"
                    >
                      Make Main
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 dark:text-[#B3B3B3] inline-flex items-center gap-0.5">
                      <Check className="w-3 h-3 text-[#1DB954]" /> Primary
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label="Remove image"
                    onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1 text-slate-500 hover:text-red-600 dark:text-[#B3B3B3] dark:hover:text-red-400"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3. Pricing & Stock */}
      <section className={sectionClass}>
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
          <Tag className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">3. Pricing &amp; Inventory</h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Selling Price (KES) *
            </label>
            <input
              type="number"
              required
              min={1}
              value={priceKES}
              onChange={(e) => setPriceKES(e.target.value)}
              placeholder="e.g. 24500"
              className={`w-full tabular-nums ${inputClass}`}
            />
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Compare-At / Original Price (KES)
            </label>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={originalPriceKES}
                onChange={(e) => setOriginalPriceKES(e.target.value)}
                placeholder="Optional"
                className={`flex-1 tabular-nums ${inputClass}`}
              />
              {previewDiscount > 0 && (
                <span className="px-2 py-1 rounded bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954] text-[11px] font-bold whitespace-nowrap">
                  -{previewDiscount}%
                </span>
              )}
            </div>
          </div>
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Available Stock *
            </label>
            <input
              type="number"
              required
              min={0}
              value={stock}
              onChange={(e) => setStock(e.target.value)}
              className={`w-full tabular-nums ${inputClass}`}
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-slate-800 dark:text-white font-medium cursor-pointer">
          <input
            type="checkbox"
            checked={isFlashDeal}
            onChange={(e) => setIsFlashDeal(e.target.checked)}
            className="accent-[#1DB954]"
          />
          <span>Highlight as Flash Deal offer</span>
        </label>
      </section>

      {/* 4. Category-Adaptive Post Features & Specifications */}
      <section className={sectionClass}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <ListChecks className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">
              4. {template.title} &amp; Specifications
            </h3>
          </div>
          <span className="px-2 py-0.5 rounded bg-[#1DB954]/15 text-[#15803D] dark:text-[#1DB954] text-[11px] font-bold">
            {selectedCategory?.name || categoryId}
          </span>
        </div>

        <div className="p-3 rounded-[6px] bg-emerald-50/70 dark:bg-[#1DB954]/10 border border-[#1DB954]/25 text-[12px] text-slate-700 dark:text-[#D4D4D4] flex items-start gap-2">
          <Sparkles className="w-4 h-4 text-[#15803D] dark:text-[#1DB954] shrink-0 mt-0.5" />
          <span>{template.uploadGuidance}</span>
        </div>

        {/* Category-tailored structured fields */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {template.categoryFields.map((field) => (
            <div key={field.key}>
              <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
                {field.label}
              </label>
              {field.type === 'select' && field.options ? (
                <select
                  value={categoryAttributes[field.key] || ''}
                  onChange={(e) =>
                    setCategoryAttributes((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  className={`w-full ${inputClass}`}
                >
                  <option value="">Select {field.label.toLowerCase()}...</option>
                  {field.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={categoryAttributes[field.key] || ''}
                  onChange={(e) =>
                    setCategoryAttributes((prev) => ({ ...prev, [field.key]: e.target.value }))
                  }
                  placeholder={field.placeholder}
                  className={`w-full ${inputClass}`}
                />
              )}
            </div>
          ))}
        </div>

        {/* Additional custom specs */}
        <div className="pt-2 border-t border-slate-200 dark:border-white/10 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-800 dark:text-white text-[12.5px]">
              Additional Technical Specifications
            </span>
            <button
              type="button"
              onClick={() => handleAddSpecRow()}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] text-[12px] font-semibold text-slate-800 dark:text-white"
            >
              <Plus className="w-3.5 h-3.5 text-[#1DB954]" />
              <span>Add Spec Row</span>
            </button>
          </div>

          {template.suggestedSpecs.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-slate-500 dark:text-[#B3B3B3]">Quick add:</span>
              {template.suggestedSpecs.map((specName) => {
                const alreadyAdded = specRows.some(
                  (r) => r.key.toLowerCase() === specName.toLowerCase()
                );
                return (
                  <button
                    key={specName}
                    type="button"
                    disabled={alreadyAdded}
                    onClick={() => handleAddSpecRow(specName)}
                    className={`px-2 py-0.5 rounded-[6px] text-[11px] font-medium border transition-colors ${
                      alreadyAdded
                        ? 'border-slate-200 dark:border-white/10 text-slate-400 opacity-60'
                        : 'border-slate-200 dark:border-white/15 bg-slate-50 hover:border-[#1DB954] text-slate-700 dark:bg-[#242424] dark:text-[#D4D4D4]'
                    }`}
                  >
                    + {specName}
                  </button>
                );
              })}
            </div>
          )}

          {specRows.map((row) => (
            <div key={row.id} className="grid grid-cols-12 gap-2 items-center">
              <input
                type="text"
                value={row.key}
                onChange={(e) =>
                  setSpecRows((prev) =>
                    prev.map((r) => (r.id === row.id ? { ...r, key: e.target.value } : r))
                  )
                }
                placeholder="Spec name (e.g. Battery)"
                className={`col-span-5 ${inputClass}`}
              />
              <input
                type="text"
                value={row.value}
                onChange={(e) =>
                  setSpecRows((prev) =>
                    prev.map((r) => (r.id === row.id ? { ...r, value: e.target.value } : r))
                  )
                }
                placeholder="Value (e.g. 5000mAh)"
                className={`col-span-6 ${inputClass}`}
              />
              <button
                type="button"
                aria-label="Remove specification"
                onClick={() => setSpecRows((prev) => prev.filter((r) => r.id !== row.id))}
                className="col-span-1 h-9 flex items-center justify-center text-slate-400 hover:text-red-500"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Interactive Variations Builder */}
      <section className={sectionClass}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
            <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">
              5. Product Variations (Sizes, Colors, Capacities)
            </h3>
          </div>
          <button
            type="button"
            onClick={handleAddCustomVariation}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-[12px] font-semibold text-slate-900 dark:text-white"
          >
            <Plus className="w-3.5 h-3.5 text-[#1DB954]" />
            <span>Add Custom Variation</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">Presets for this category:</span>
          {template.variationPresets.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => handleAddVariationPreset(preset)}
              className="px-2.5 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 hover:border-[#1DB954] dark:bg-[#242424] text-[11.5px] font-semibold text-slate-800 dark:text-white"
            >
              + {preset.name} ({preset.options.slice(0, 3).join(', ')})
            </button>
          ))}
        </div>

        {variations.length === 0 ? (
          <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
            Optional: add variation groups like Color, Size, Storage, or Pack Size so shoppers can pick exact options.
          </p>
        ) : (
          <div className="space-y-3">
            {variations.map((group, gIdx) => (
              <div
                key={`var-group-${gIdx}`}
                className="p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2.5"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={group.name}
                    onChange={(e) =>
                      setVariations((prev) =>
                        prev.map((v, i) => (i === gIdx ? { ...v, name: e.target.value } : v))
                      )
                    }
                    placeholder="Variation name (e.g. Color, Size)"
                    className={`flex-1 bg-white dark:bg-[#181818] font-semibold ${inputClass}`}
                  />
                  <button
                    type="button"
                    onClick={() => setVariations((prev) => prev.filter((_, i) => i !== gIdx))}
                    className="px-2.5 h-9 rounded-[6px] border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 text-[12px] font-semibold hover:bg-red-50 dark:hover:bg-red-500/10"
                  >
                    Remove
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {group.options.map((opt, oIdx) => (
                    <span
                      key={`${opt}_${oIdx}`}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/15 text-[12px] font-medium text-slate-800 dark:text-white"
                    >
                      <span>{opt}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setVariations((prev) =>
                            prev.map((v, i) =>
                              i === gIdx
                                ? { ...v, options: v.options.filter((_, oi) => oi !== oIdx) }
                                : v
                            )
                          )
                        }
                        className="text-slate-400 hover:text-red-500"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={optionInputs[gIdx] || ''}
                    onChange={(e) =>
                      setOptionInputs((prev) => ({ ...prev, [gIdx]: e.target.value }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddVariationOption(gIdx);
                      }
                    }}
                    placeholder="Add options (e.g. Red, Blue or press Enter)"
                    className={`flex-1 bg-white dark:bg-[#181818] ${inputClass}`}
                  />
                  <button
                    type="button"
                    onClick={() => handleAddVariationOption(gIdx)}
                    className="px-3 h-9 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12px] font-bold"
                  >
                    Add
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 6. Weight, Units, Dimensions & Shipping */}
      <section className={sectionClass}>
        <div className="flex items-center gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
          <Scale className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">
            6. Weight, Units, Dimensions &amp; Delivery
          </h3>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              {template.weightLabel}
            </label>
            <div className="flex gap-1.5">
              <input
                type="number"
                min={0}
                step="any"
                value={weightValue}
                onChange={(e) => setWeightValue(e.target.value)}
                placeholder="0.5"
                className={`w-24 sm:w-28 tabular-nums ${inputClass}`}
              />
              <select
                value={weightUnit}
                onChange={(e) => setWeightUnit(e.target.value as ProductWeightUnit)}
                className={`flex-1 min-w-0 ${inputClass}`}
              >
                {WEIGHT_UNIT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-[#B3B3B3] mt-1">
              Shipping equivalent: <strong className="text-slate-700 dark:text-white">{computedWeightKg} kg</strong>
            </p>
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Dimensions (L × W × H){template.showDimensions ? '' : ' (Optional)'}
            </label>
            <input
              type="text"
              value={dimensionsCm}
              onChange={(e) => setDimensionsCm(e.target.value)}
              placeholder={template.dimensionsPlaceholder}
              className={`w-full ${inputClass}`}
            />
          </div>

          <div>
            <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
              Product Delivery Fee (KES)
            </label>
            <input
              type="number"
              min={0}
              value={deliveryFeeKES}
              onChange={(e) => setDeliveryFeeKES(e.target.value)}
              className={`w-full tabular-nums ${inputClass}`}
            />
          </div>
        </div>

        {/* Express Delivery + Handling Classification */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-200 dark:border-white/10">
          <div className="p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2">
            <label className="inline-flex items-center gap-2 text-[12.5px] font-semibold text-slate-900 dark:text-white cursor-pointer">
              <input
                type="checkbox"
                checked={expressDeliveryEnabled}
                onChange={(e) => setExpressDeliveryEnabled(e.target.checked)}
                className="accent-[#1DB954]"
              />
              <span>Enable Express Delivery</span>
            </label>
            {expressDeliveryEnabled && (
              <div>
                <label className="block text-[11.5px] text-slate-600 dark:text-[#B3B3B3] mb-1">
                  Express Delivery Price (KES)
                </label>
                <input
                  type="number"
                  min={0}
                  value={expressDeliveryFeeKES}
                  onChange={(e) => setExpressDeliveryFeeKES(e.target.value)}
                  className={`w-full tabular-nums bg-white dark:bg-[#181818] ${inputClass}`}
                />
              </div>
            )}
          </div>

          <div className="p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2">
            <span className="block text-[12.5px] font-semibold text-slate-900 dark:text-white">
              Handling &amp; Parcel Classification
            </span>
            <div className="flex flex-wrap gap-1.5">
              {HANDLING_TAG_OPTIONS.map((tagOpt) => {
                const selected = handlingTags.includes(tagOpt.value);
                return (
                  <button
                    key={tagOpt.value}
                    type="button"
                    onClick={() =>
                      setHandlingTags((prev) =>
                        prev.includes(tagOpt.value)
                          ? prev.filter((t) => t !== tagOpt.value)
                          : [...prev, tagOpt.value]
                      )
                    }
                    className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold border transition-colors ${
                      selected
                        ? 'bg-amber-500/20 border-amber-500 text-amber-800 dark:text-[#FBBF24]'
                        : 'bg-white dark:bg-[#181818] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#B3B3B3]'
                    }`}
                  >
                    {tagOpt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div>
          <label className="block font-medium text-slate-600 dark:text-[#B3B3B3] mb-1">
            Dispatch &amp; Shipping Note
          </label>
          <div className="flex items-center gap-2">
            <Truck className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={shippingInfo}
              onChange={(e) => setShippingInfo(e.target.value)}
              placeholder="e.g. Same-day Nairobi dispatch · 1–3 days countrywide"
              className={`flex-1 ${inputClass}`}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <span className="block font-medium text-slate-600 dark:text-[#B3B3B3] text-[12px]">
            Available Delivery Regions
          </span>
          <div className="flex flex-wrap gap-1.5">
            {DELIVERY_COUNTIES.map((county) => {
              const selected = deliveryLocations.includes(county);
              return (
                <button
                  key={county}
                  type="button"
                  onClick={() => toggleLocation(county)}
                  className={`px-2.5 py-1 rounded-[6px] text-[11.5px] font-semibold border transition-colors ${
                    selected
                      ? 'bg-[#1DB954]/15 border-[#1DB954] text-[#15803D] dark:text-[#1DB954]'
                      : 'bg-slate-50 dark:bg-[#242424] border-slate-200 dark:border-white/10 text-slate-600 dark:text-[#B3B3B3]'
                  }`}
                >
                  {county}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 7. Rich Product Description */}
      <section className={sectionClass}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
          <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">
            7. Detailed Product Description *
          </h3>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => insertDescriptionSnippet('highlights')}
              className="px-2 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-[11px] font-semibold text-slate-700 dark:text-white hover:border-[#1DB954]"
            >
              + Key Highlights
            </button>
            <button
              type="button"
              onClick={() => insertDescriptionSnippet('box')}
              className="px-2 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-[11px] font-semibold text-slate-700 dark:text-white hover:border-[#1DB954]"
            >
              + In the Box
            </button>
            <button
              type="button"
              onClick={() => insertDescriptionSnippet('care')}
              className="px-2 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] text-[11px] font-semibold text-slate-700 dark:text-white hover:border-[#1DB954]"
            >
              + Care &amp; Warranty
            </button>
          </div>
        </div>

        <textarea
          required
          minLength={10}
          maxLength={4000}
          rows={6}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe features, materials, usage benefits, package contents, and warranty coverage..."
          className="w-full p-3 border border-slate-200 dark:border-white/10 rounded-[6px] bg-slate-50 dark:bg-[#242424] text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-[#737373] text-[13px] focus:outline-none focus:border-[#1DB954]"
        />
        <div className="flex items-center justify-between text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
          <span>Minimum 10 characters required</span>
          <span className="tabular-nums">{description.length} / 4000</span>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="h-[32px] px-3 rounded-[6px] border border-slate-200 dark:border-white/15 text-slate-700 dark:text-[#D4D4D4] text-[12px] font-semibold hover:bg-slate-100 dark:hover:bg-[#242424] cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || uploadingImages}
          className="h-[32px] px-3.5 bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-[12px] font-bold rounded-[6px] cursor-pointer"
        >
          {saving ? 'Saving...' : editingProduct ? 'Save Updates' : 'Publish'}
        </button>
      </div>

      <ImageEditorModal
        file={cropQueue[0] || null}
        title="Crop Product Photo"
        defaultAspect="1:1"
        maxOutputDimension={1200}
        queueIndex={0}
        queueTotal={cropQueue.length}
        onCancel={() => setCropQueue([])}
        onSkip={cropQueue.length > 1 ? advanceCropQueue : undefined}
        onConfirm={(editedFile) => {
          void uploadSingleProductImage(editedFile);
          advanceCropQueue();
        }}
      />
    </form>
  );
}
