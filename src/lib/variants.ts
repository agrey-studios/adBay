import type { Product, ProductVariation } from '../types/marketplace';

export type VariantDisplayType = 'chips' | 'dropdown' | 'swatch' | 'image';

export interface VariantOptionGroup {
  id: string;
  name: string;
  values: string[];
  displayType: VariantDisplayType;
  colorMap?: Record<string, string>;
  imageMap?: Record<string, string>;
}

export interface VariantCombination {
  key: string;
  selections: Record<string, string>;
  priceKES: number;
  stock?: number;
  sku?: string;
  imageUrl?: string;
  active: boolean;
  deliveryFeeOverrideKES?: number;
}

export interface ProductVariantConfig {
  options: VariantOptionGroup[];
  combinations: VariantCombination[];
  defaultCombinationKey?: string;
}

export interface SellerVariantTemplate {
  id: string;
  name: string;
  categoryId?: string;
  options: VariantOptionGroup[];
  defaultRules?: Array<{
    key: string;
    priceKES?: number;
    stock?: number;
    sku?: string;
    active?: boolean;
    deliveryFeeOverrideKES?: number;
  }>;
  updatedAt: number;
}

export interface VariantResolutionResult {
  hasMatrix: boolean;
  isComplete: boolean;
  missingOptions: string[];
  exactMatch: VariantCombination | null;
  isBuyable: boolean;
  unavailableReason: string | null;
  effectivePriceKES: number;
  priceRangeKES: { min: number; max: number } | null;
  effectiveStock: number;
  effectiveSku: string;
  effectiveImageUrl: string | null;
  effectiveDeliveryFeeOverrideKES: number | undefined;
}

export interface VariantModerationIssue {
  type: 'abusive_term' | 'bait_pricing' | 'invalid_price';
  message: string;
}

export const COMBINATION_SOFT_WARNING_THRESHOLD = 100;

export const VARIANT_DISPLAY_TYPE_OPTIONS: Array<{ value: VariantDisplayType; label: string }> = [
  { value: 'chips', label: 'Chips' },
  { value: 'dropdown', label: 'Dropdown' },
  { value: 'swatch', label: 'Colour Swatch' },
  { value: 'image', label: 'Image Buttons' },
];

const RESTRICTED_VARIANT_TERMS = [
  'cocaine',
  'heroin',
  'methamphetamine',
  'bhang',
  'firearm',
  'ak-47',
  'glock',
  'counterfeit',
  'stolen phone',
  'porn',
  'escort service',
  'kill ',
  'scam',
];

export function makeVariantOptionId(): string {
  return `opt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function makeVariantTemplateId(): string {
  return `vtpl_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function makeVariantComboKey(
  options: Array<{ name: string }>,
  selections: Record<string, string>
): string {
  return options
    .map((o) => o.name.trim())
    .filter(Boolean)
    .map((name) => `${name}=${(selections[name] ?? '').trim()}`)
    .join('|');
}

function makeNormalizedSelectionsSignature(selections: Record<string, string>): string {
  return Object.entries(selections)
    .map(([k, v]) => `${k.trim().toLowerCase()}=${String(v ?? '').trim().toLowerCase()}`)
    .sort()
    .join('|');
}

export function computeCombinationCount(options: Array<{ name: string; values: string[] }>): number {
  const active = options.filter((o) => o.name.trim() && o.values.some((v) => v.trim()));
  if (active.length === 0) return 0;
  return active.reduce((acc, g) => acc * g.values.filter((v) => v.trim()).length, 1);
}

export function shouldWarnTooManyCombinations(
  options: Array<{ name: string; values: string[] }>
): { count: number; warn: boolean; message: string } {
  const count = computeCombinationCount(options);
  const warn = count > COMBINATION_SOFT_WARNING_THRESHOLD;
  return {
    count,
    warn,
    message: warn
      ? `You have ${count} combinations. This may be hard for buyers to choose. Continue?`
      : '',
  };
}

export function getEffectiveDisplayType(group: VariantOptionGroup): VariantDisplayType {
  if (group.values.length > 8 && group.displayType === 'chips') {
    return 'dropdown';
  }
  return group.displayType || 'chips';
}

export function generateVariantCombinations(
  options: VariantOptionGroup[],
  existingCombinations: VariantCombination[] = []
): VariantCombination[] {
  const active = options
    .map((g) => ({
      ...g,
      name: g.name.trim(),
      values: g.values.map((v) => v.trim()).filter(Boolean),
    }))
    .filter((g) => g.name && g.values.length > 0);

  if (active.length === 0) return [];

  const existingByKey = new Map<string, VariantCombination>();
  const existingBySig = new Map<string, VariantCombination>();
  for (const combo of existingCombinations) {
    existingByKey.set(combo.key, combo);
    existingBySig.set(makeNormalizedSelectionsSignature(combo.selections || {}), combo);
  }

  let acc: Array<Record<string, string>> = [{}];
  for (const grp of active) {
    const next: Array<Record<string, string>> = [];
    for (const partial of acc) {
      for (const val of grp.values) {
        next.push({ ...partial, [grp.name]: val });
      }
    }
    acc = next;
  }

  return acc.map((selections) => {
    const key = makeVariantComboKey(active, selections);
    const sig = makeNormalizedSelectionsSignature(selections);
    const prev = existingByKey.get(key) || existingBySig.get(sig);
    return {
      key,
      selections,
      priceKES: typeof prev?.priceKES === 'number' && Number.isFinite(prev.priceKES) ? prev.priceKES : 0,
      ...(typeof prev?.stock === 'number' && Number.isFinite(prev.stock) ? { stock: prev.stock } : {}),
      ...(prev?.sku ? { sku: prev.sku } : {}),
      ...(prev?.imageUrl ? { imageUrl: prev.imageUrl } : {}),
      active: prev ? prev.active !== false : true,
      ...(typeof prev?.deliveryFeeOverrideKES === 'number' &&
      Number.isFinite(prev.deliveryFeeOverrideKES)
        ? { deliveryFeeOverrideKES: prev.deliveryFeeOverrideKES }
        : {}),
    };
  });
}

export function formatVariantSelectionSummary(
  options: Array<{ name: string }>,
  selections: Record<string, string>
): string {
  const ordered = options
    .map((o) => o.name.trim())
    .filter((name) => name && selections[name]?.trim())
    .map((name) => `${name}: ${selections[name].trim()}`);
  if (ordered.length > 0) return ordered.join(', ');
  return Object.entries(selections)
    .filter(([, v]) => String(v || '').trim())
    .map(([k, v]) => `${k}: ${String(v).trim()}`)
    .join(', ');
}

export function parseVariantSelectionString(
  raw: string | undefined,
  options: VariantOptionGroup[]
): Record<string, string> {
  const result: Record<string, string> = {};
  if (!raw || !raw.trim() || options.length === 0) return result;
  const trimmed = raw.trim();

  // Preferred format: "Storage: 1TB, RAM: 16GB"
  if (trimmed.includes(':')) {
    const parts = trimmed.split(/\s*,\s*/);
    for (const part of parts) {
      const idx = part.indexOf(':');
      if (idx <= 0) continue;
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      const matchedOpt = options.find((o) => o.name.trim().toLowerCase() === k.toLowerCase());
      if (matchedOpt && v) {
        result[matchedOpt.name] = v;
      }
    }
    if (Object.keys(result).length > 0) return result;
  }

  // Fallback format: "1TB / 16GB"
  const slashParts = trimmed.split(/\s*\/\s*/).filter(Boolean);
  if (slashParts.length > 0) {
    slashParts.forEach((val, idx) => {
      if (options[idx]) {
        result[options[idx].name] = val;
      }
    });
  }
  return result;
}

export function resolveProductVariantConfig(product: {
  variations?: ProductVariation[];
  live_data?: Record<string, unknown>;
} | null | undefined): ProductVariantConfig | null {
  if (!product) return null;
  const rawCfg = product.live_data?.variantConfig as Partial<ProductVariantConfig> | undefined;
  if (rawCfg && Array.isArray(rawCfg.options) && rawCfg.options.length > 0) {
    const options: VariantOptionGroup[] = rawCfg.options
      .map((g, idx) => ({
        id: typeof g.id === 'string' && g.id ? g.id : `opt_${idx}`,
        name: String(g.name || '').trim(),
        values: Array.isArray(g.values) ? g.values.map((v) => String(v).trim()).filter(Boolean) : [],
        displayType: (
          g.displayType === 'dropdown' || g.displayType === 'swatch' || g.displayType === 'image'
            ? g.displayType
            : 'chips'
        ) as VariantDisplayType,
        ...(g.colorMap && typeof g.colorMap === 'object' ? { colorMap: g.colorMap } : {}),
        ...(g.imageMap && typeof g.imageMap === 'object' ? { imageMap: g.imageMap } : {}),
      }))
      .filter((g) => g.name && g.values.length > 0);

    if (options.length === 0) return null;

    const combinations: VariantCombination[] = Array.isArray(rawCfg.combinations)
      ? rawCfg.combinations
          .filter((c) => c && typeof c === 'object')
          .map((c) => ({
            key: String(c.key || makeVariantComboKey(options, c.selections || {})),
            selections: c.selections && typeof c.selections === 'object' ? { ...c.selections } : {},
            priceKES: Math.max(0, Number(c.priceKES) || 0),
            ...(typeof c.stock === 'number' && Number.isFinite(c.stock)
              ? { stock: Math.max(0, Math.floor(c.stock)) }
              : {}),
            ...(c.sku ? { sku: String(c.sku).trim() } : {}),
            ...(c.imageUrl ? { imageUrl: String(c.imageUrl).trim() } : {}),
            active: c.active !== false,
            ...(typeof c.deliveryFeeOverrideKES === 'number' &&
            Number.isFinite(c.deliveryFeeOverrideKES) &&
            c.deliveryFeeOverrideKES >= 0
              ? { deliveryFeeOverrideKES: Math.round(c.deliveryFeeOverrideKES) }
              : {}),
          }))
      : [];

    return {
      options,
      combinations,
      ...(typeof rawCfg.defaultCombinationKey === 'string' && rawCfg.defaultCombinationKey
        ? { defaultCombinationKey: rawCfg.defaultCombinationKey }
        : {}),
    };
  }

  // Legacy fallback: product.variations without combination matrix
  if (Array.isArray(product.variations) && product.variations.length > 0) {
    const options: VariantOptionGroup[] = product.variations
      .map((v, idx) => ({
        id: `legacy_${idx}`,
        name: String(v.name || '').trim(),
        values: Array.isArray(v.options) ? v.options.map((o) => String(o).trim()).filter(Boolean) : [],
        displayType: /colou?r/i.test(v.name || '') ? ('swatch' as const) : ('chips' as const),
      }))
      .filter((g) => g.name && g.values.length > 0);
    if (options.length === 0) return null;
    return { options, combinations: [] };
  }

  return null;
}

export function getDefaultSelectionsForConfig(
  config: ProductVariantConfig | null
): Record<string, string> {
  if (!config || config.options.length === 0) return {};
  if (config.combinations.length > 0) {
    const preferred =
      (config.defaultCombinationKey
        ? config.combinations.find(
            (c) =>
              c.key === config.defaultCombinationKey &&
              c.active !== false &&
              (c.stock === undefined || c.stock > 0)
          )
        : undefined) ||
      config.combinations.find(
        (c) => c.active !== false && (c.stock === undefined || c.stock > 0)
      );
    if (preferred) {
      return { ...preferred.selections };
    }
    return {};
  }
  // Legacy variations without combinations
  const defaults: Record<string, string> = {};
  config.options.forEach((g) => {
    if (g.values[0]) defaults[g.name] = g.values[0];
  });
  return defaults;
}

export function getPriceRangeForCombinations(
  combinations: VariantCombination[]
): { min: number; max: number } | null {
  const valid = combinations
    .filter((c) => c.active !== false && c.priceKES > 0 && (c.stock === undefined || c.stock > 0))
    .map((c) => c.priceKES);
  const pool = valid.length > 0 ? valid : combinations.filter((c) => c.priceKES > 0).map((c) => c.priceKES);
  if (pool.length === 0) return null;
  return {
    min: Math.min(...pool),
    max: Math.max(...pool),
  };
}

export function resolveCombinationForSelections(
  product: {
    priceKES: number;
    stock: number;
    sku: string;
    images: string[];
    deliveryFeeKES?: number;
  },
  config: ProductVariantConfig | null,
  selections: Record<string, string>
): VariantResolutionResult {
  if (!config || config.options.length === 0) {
    const inStock = product.stock > 0;
    return {
      hasMatrix: false,
      isComplete: true,
      missingOptions: [],
      exactMatch: null,
      isBuyable: inStock,
      unavailableReason: inStock ? null : 'Currently Out of Stock',
      effectivePriceKES: product.priceKES,
      priceRangeKES: null,
      effectiveStock: product.stock,
      effectiveSku: product.sku,
      effectiveImageUrl: product.images[0] || null,
      effectiveDeliveryFeeOverrideKES: undefined,
    };
  }

  const missingOptions = config.options
    .map((g) => g.name)
    .filter((name) => !selections[name] || !selections[name].trim());

  const hasMatrix = config.combinations.length > 0;
  const priceRangeKES = hasMatrix ? getPriceRangeForCombinations(config.combinations) : null;

  // Image map fallback from selected option values
  let valueImage: string | null = null;
  for (const g of config.options) {
    const chosenVal = selections[g.name];
    if (chosenVal && g.imageMap?.[chosenVal]) {
      valueImage = g.imageMap[chosenVal];
      break;
    }
  }

  if (missingOptions.length > 0) {
    return {
      hasMatrix,
      isComplete: false,
      missingOptions,
      exactMatch: null,
      isBuyable: false,
      unavailableReason: `Select ${missingOptions[0]}`,
      effectivePriceKES: priceRangeKES?.min ?? product.priceKES,
      priceRangeKES,
      effectiveStock: product.stock,
      effectiveSku: product.sku,
      effectiveImageUrl: valueImage || product.images[0] || null,
      effectiveDeliveryFeeOverrideKES: undefined,
    };
  }

  if (!hasMatrix) {
    const inStock = product.stock > 0;
    return {
      hasMatrix: false,
      isComplete: true,
      missingOptions: [],
      exactMatch: null,
      isBuyable: inStock,
      unavailableReason: inStock ? null : 'Currently Out of Stock',
      effectivePriceKES: product.priceKES,
      priceRangeKES: null,
      effectiveStock: product.stock,
      effectiveSku: product.sku,
      effectiveImageUrl: valueImage || product.images[0] || null,
      effectiveDeliveryFeeOverrideKES: undefined,
    };
  }

  const targetKey = makeVariantComboKey(config.options, selections);
  const targetSig = makeNormalizedSelectionsSignature(selections);
  const exact =
    config.combinations.find((c) => c.key === targetKey) ||
    config.combinations.find((c) => makeNormalizedSelectionsSignature(c.selections) === targetSig) ||
    null;

  if (!exact) {
    return {
      hasMatrix: true,
      isComplete: true,
      missingOptions: [],
      exactMatch: null,
      isBuyable: false,
      unavailableReason: 'This combination is currently unavailable',
      effectivePriceKES: priceRangeKES?.min ?? product.priceKES,
      priceRangeKES,
      effectiveStock: 0,
      effectiveSku: product.sku,
      effectiveImageUrl: valueImage || product.images[0] || null,
      effectiveDeliveryFeeOverrideKES: undefined,
    };
  }

  const effectiveStock = typeof exact.stock === 'number' ? exact.stock : product.stock;
  const disabled = exact.active === false;
  const outOfStock = effectiveStock <= 0;
  const invalidPrice = !(exact.priceKES > 0);
  const isBuyable = !disabled && !outOfStock && !invalidPrice;

  return {
    hasMatrix: true,
    isComplete: true,
    missingOptions: [],
    exactMatch: exact,
    isBuyable,
    unavailableReason: disabled
      ? 'This variant is disabled by the seller'
      : outOfStock
        ? 'Selected combination is out of stock'
        : invalidPrice
          ? 'Price unavailable for this combination'
          : null,
    effectivePriceKES: exact.priceKES > 0 ? exact.priceKES : product.priceKES,
    priceRangeKES,
    effectiveStock,
    effectiveSku: exact.sku || product.sku,
    effectiveImageUrl: exact.imageUrl || valueImage || product.images[0] || null,
    effectiveDeliveryFeeOverrideKES:
      typeof exact.deliveryFeeOverrideKES === 'number' && exact.deliveryFeeOverrideKES >= 0
        ? exact.deliveryFeeOverrideKES
        : undefined,
  };
}

export function resolveCombinationFromCartString(
  product: {
    priceKES: number;
    stock: number;
    sku: string;
    images: string[];
    deliveryFeeKES?: number;
    variations?: ProductVariation[];
    live_data?: Record<string, unknown>;
  },
  selectedVariation?: string
): {
  priceKES: number;
  sku: string;
  imageUrl?: string;
  deliveryFeeOverrideKES?: number;
  matchedCombo?: VariantCombination | null;
} {
  const config = resolveProductVariantConfig(product);
  if (!config || config.combinations.length === 0 || !selectedVariation) {
    return {
      priceKES: product.priceKES,
      sku: product.sku,
      imageUrl: product.images[0],
      deliveryFeeOverrideKES: undefined,
      matchedCombo: null,
    };
  }
  const selections = parseVariantSelectionString(selectedVariation, config.options);
  const res = resolveCombinationForSelections(product, config, selections);
  if (!res.exactMatch || res.exactMatch.priceKES <= 0) {
    return {
      priceKES: product.priceKES,
      sku: product.sku,
      imageUrl: product.images[0],
      deliveryFeeOverrideKES: undefined,
      matchedCombo: null,
    };
  }
  return {
    priceKES: res.effectivePriceKES,
    sku: res.effectiveSku,
    imageUrl: res.effectiveImageUrl || product.images[0],
    deliveryFeeOverrideKES: res.effectiveDeliveryFeeOverrideKES,
    matchedCombo: res.exactMatch,
  };
}

// ---------------------------------------------------------------------------
// Bulk Tools
// ---------------------------------------------------------------------------

export function bulkSetAllPrice(
  combinations: VariantCombination[],
  priceKES: number
): VariantCombination[] {
  const clean = Math.max(0, Math.round(Number(priceKES) || 0));
  return combinations.map((c) => ({ ...c, priceKES: clean }));
}

export function bulkSetAllStock(
  combinations: VariantCombination[],
  stock: number
): VariantCombination[] {
  const clean = Math.max(0, Math.floor(Number(stock) || 0));
  return combinations.map((c) => ({ ...c, stock: clean }));
}

export function bulkSetPriceByOptionValue(
  combinations: VariantCombination[],
  optionName: string,
  optionValue: string,
  amountKES: number,
  mode: 'set' | 'add'
): VariantCombination[] {
  const targetOpt = optionName.trim().toLowerCase();
  const targetVal = optionValue.trim().toLowerCase();
  const num = Number(amountKES) || 0;

  return combinations.map((c) => {
    const matchedEntry = Object.entries(c.selections).find(
      ([k, v]) => k.trim().toLowerCase() === targetOpt && String(v).trim().toLowerCase() === targetVal
    );
    if (!matchedEntry) return c;
    const nextPrice =
      mode === 'add' ? Math.max(0, Math.round(c.priceKES + num)) : Math.max(0, Math.round(num));
    return { ...c, priceKES: nextPrice };
  });
}

export function bulkCopyDown(
  combinations: VariantCombination[],
  field: 'priceKES' | 'stock' | 'deliveryFeeOverrideKES'
): VariantCombination[] {
  if (combinations.length === 0) return combinations;
  const seed = combinations[0][field];
  if (seed === undefined) return combinations;
  return combinations.map((c, idx) => {
    if (idx === 0) return c;
    if (field === 'priceKES') return { ...c, priceKES: Number(seed) || 0 };
    if (field === 'stock') return { ...c, stock: Math.max(0, Math.floor(Number(seed) || 0)) };
    return { ...c, deliveryFeeOverrideKES: Math.max(0, Math.round(Number(seed) || 0)) };
  });
}

function escapeCsvCell(val: unknown): string {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells.map((s) => s.trim());
}

export function exportVariantsToCsv(
  options: VariantOptionGroup[],
  combinations: VariantCombination[]
): string {
  const optNames = options.map((o) => o.name.trim()).filter(Boolean);
  const headers = ['key', ...optNames, 'priceKES', 'stock', 'sku', 'imageUrl', 'active', 'deliveryFeeOverrideKES'];
  const rows = [headers.map(escapeCsvCell).join(',')];
  for (const combo of combinations) {
    rows.push(
      [
        combo.key,
        ...optNames.map((name) => combo.selections[name] ?? ''),
        combo.priceKES || '',
        combo.stock ?? '',
        combo.sku ?? '',
        combo.imageUrl ?? '',
        combo.active !== false ? 'true' : 'false',
        combo.deliveryFeeOverrideKES ?? '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return rows.join('\n');
}

export function importVariantsFromCsv(
  csvText: string,
  options: VariantOptionGroup[],
  existingCombinations: VariantCombination[]
): { combinations: VariantCombination[]; updatedCount: number; error?: string } {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    return { combinations: existingCombinations, updatedCount: 0, error: 'CSV must include a header row and at least one variant row.' };
  }
  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const keyIdx = headers.indexOf('key');
  const priceIdx = headers.indexOf('pricekes');
  const stockIdx = headers.indexOf('stock');
  const skuIdx = headers.indexOf('sku');
  const imgIdx = headers.indexOf('imageurl');
  const activeIdx = headers.indexOf('active');
  const feeIdx = headers.indexOf('deliveryfeeoverridekes');

  if (priceIdx === -1) {
    return { combinations: existingCombinations, updatedCount: 0, error: 'CSV is missing required "priceKES" column.' };
  }

  const next = existingCombinations.map((c) => ({ ...c, selections: { ...c.selections } }));
  const indexByKey = new Map<string, number>();
  const indexBySig = new Map<string, number>();
  next.forEach((c, i) => {
    indexByKey.set(c.key.toLowerCase(), i);
    indexBySig.set(makeNormalizedSelectionsSignature(c.selections), i);
  });

  const optNames = options.map((o) => o.name.trim()).filter(Boolean);
  const optColIndices = optNames.map((name) => ({
    name,
    idx: headers.indexOf(name.toLowerCase()),
  }));

  let updatedCount = 0;
  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i]);
    let targetIdx: number | undefined;
    if (keyIdx >= 0 && cells[keyIdx]) {
      targetIdx = indexByKey.get(cells[keyIdx].toLowerCase());
    }
    if (targetIdx === undefined && optColIndices.every((o) => o.idx >= 0)) {
      const sels: Record<string, string> = {};
      optColIndices.forEach((o) => {
        sels[o.name] = cells[o.idx] || '';
      });
      targetIdx = indexBySig.get(makeNormalizedSelectionsSignature(sels));
    }
    if (targetIdx === undefined) continue;

    const current = next[targetIdx];
    const parsedPrice = Number(cells[priceIdx]);
    if (Number.isFinite(parsedPrice) && parsedPrice >= 0) {
      current.priceKES = Math.round(parsedPrice);
    }
    if (stockIdx >= 0 && cells[stockIdx] !== '') {
      const s = Number(cells[stockIdx]);
      if (Number.isFinite(s) && s >= 0) current.stock = Math.floor(s);
    }
    if (skuIdx >= 0 && cells[skuIdx] !== '') {
      current.sku = cells[skuIdx];
    }
    if (imgIdx >= 0 && cells[imgIdx] !== '') {
      current.imageUrl = cells[imgIdx];
    }
    if (activeIdx >= 0 && cells[activeIdx] !== '') {
      const rawAct = cells[activeIdx].toLowerCase();
      current.active = !['false', '0', 'no', 'disabled', 'off'].includes(rawAct);
    }
    if (feeIdx >= 0 && cells[feeIdx] !== '') {
      const f = Number(cells[feeIdx]);
      if (Number.isFinite(f) && f >= 0) current.deliveryFeeOverrideKES = Math.round(f);
    }
    updatedCount += 1;
  }

  return { combinations: next, updatedCount };
}

// ---------------------------------------------------------------------------
// Templates (per-seller copy-on-apply so listing edits never mutate templates)
// ---------------------------------------------------------------------------

export function cloneTemplateToListingOptions(template: SellerVariantTemplate): {
  options: VariantOptionGroup[];
  combinations: VariantCombination[];
} {
  const options: VariantOptionGroup[] = template.options.map((g) => ({
    id: makeVariantOptionId(),
    name: g.name,
    values: [...g.values],
    displayType: g.displayType,
    ...(g.colorMap ? { colorMap: { ...g.colorMap } } : {}),
    ...(g.imageMap ? { imageMap: { ...g.imageMap } } : {}),
  }));
  const ruleCombos: VariantCombination[] = (template.defaultRules || []).map((r) => {
    const sels: Record<string, string> = {};
    r.key.split('|').forEach((pair) => {
      const idx = pair.indexOf('=');
      if (idx > 0) sels[pair.slice(0, idx)] = pair.slice(idx + 1);
    });
    return {
      key: r.key,
      selections: sels,
      priceKES: r.priceKES ?? 0,
      ...(typeof r.stock === 'number' ? { stock: r.stock } : {}),
      ...(r.sku ? { sku: r.sku } : {}),
      active: r.active !== false,
      ...(typeof r.deliveryFeeOverrideKES === 'number'
        ? { deliveryFeeOverrideKES: r.deliveryFeeOverrideKES }
        : {}),
    };
  });
  return {
    options,
    combinations: generateVariantCombinations(options, ruleCombos),
  };
}

const VARIANT_TEMPLATES_STORAGE_PREFIX = 'adbay_variant_templates_v1_';

export function loadLocalVariantTemplates(sellerId: string): SellerVariantTemplate[] {
  if (typeof window === 'undefined' || !sellerId) return [];
  try {
    const raw = localStorage.getItem(`${VARIANT_TEMPLATES_STORAGE_PREFIX}${sellerId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SellerVariantTemplate[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalVariantTemplates(sellerId: string, templates: SellerVariantTemplate[]): void {
  if (typeof window === 'undefined' || !sellerId) return;
  try {
    localStorage.setItem(`${VARIANT_TEMPLATES_STORAGE_PREFIX}${sellerId}`, JSON.stringify(templates));
  } catch {
    // ignore storage errors
  }
}

// ---------------------------------------------------------------------------
// Admin Read-Only Moderation Flagger (Illegal/Abusive Terms & Bait Pricing)
// ---------------------------------------------------------------------------

export function auditProductVariantsForAdmin(product: {
  priceKES: number;
  variations?: ProductVariation[];
  live_data?: Record<string, unknown>;
}): { flagged: boolean; issues: VariantModerationIssue[] } {
  const config = resolveProductVariantConfig(product);
  const issues: VariantModerationIssue[] = [];
  if (!config) return { flagged: false, issues };

  for (const grp of config.options) {
    const haystack = [grp.name, ...grp.values].join(' ').toLowerCase();
    const matched = RESTRICTED_VARIANT_TERMS.find((term) => haystack.includes(term));
    if (matched) {
      issues.push({
        type: 'abusive_term',
        message: `Option "${grp.name}" contains restricted/flagged term "${matched.trim()}".`,
      });
    }
  }

  const activeCombos = config.combinations.filter((c) => c.active !== false);
  const invalidPriceCount = activeCombos.filter((c) => !(c.priceKES > 0)).length;
  if (invalidPriceCount > 0) {
    issues.push({
      type: 'invalid_price',
      message: `${invalidPriceCount} active combination(s) have missing/zero price.`,
    });
  }

  const validPrices = activeCombos.map((c) => c.priceKES).filter((p) => p > 0);
  if (validPrices.length >= 2) {
    const min = Math.min(...validPrices);
    const max = Math.max(...validPrices);
    if (max >= 1000 && min < max * 0.1) {
      issues.push({
        type: 'bait_pricing',
        message: `Possible bait pricing: KES ${min.toLocaleString()} vs KES ${max.toLocaleString()} (${Math.round((min / max) * 100)}% ratio).`,
      });
    }
  }

  return { flagged: issues.length > 0, issues };
}

// ---------------------------------------------------------------------------
// Firestore Bridge Helpers
// ---------------------------------------------------------------------------

export function toLegacyVariationsArray(options: VariantOptionGroup[]): ProductVariation[] {
  return options
    .map((g) => ({
      name: g.name.trim(),
      options: g.values.map((v) => v.trim()).filter(Boolean),
    }))
    .filter((g) => g.name && g.options.length > 0)
    .slice(0, 12);
}

export function sanitizeVariantConfigForFirestore(
  config: ProductVariantConfig | null
): ProductVariantConfig | null {
  if (!config || config.options.length === 0) return null;
  const cleanedOptions = config.options
    .map((g) => ({
      id: g.id || makeVariantOptionId(),
      name: g.name.trim(),
      values: g.values.map((v) => v.trim()).filter(Boolean),
      displayType: g.displayType || 'chips',
      ...(g.colorMap && Object.keys(g.colorMap).length > 0 ? { colorMap: g.colorMap } : {}),
      ...(g.imageMap && Object.keys(g.imageMap).length > 0 ? { imageMap: g.imageMap } : {}),
    }))
    .filter((g) => g.name && g.values.length > 0);
  if (cleanedOptions.length === 0) return null;

  const cleanedCombos = config.combinations.map((c) => ({
    key: c.key,
    selections: c.selections,
    priceKES: Math.max(0, Math.round(Number(c.priceKES) || 0)),
    ...(typeof c.stock === 'number' && Number.isFinite(c.stock)
      ? { stock: Math.max(0, Math.floor(c.stock)) }
      : {}),
    ...(c.sku && c.sku.trim() ? { sku: c.sku.trim().slice(0, 64) } : {}),
    ...(c.imageUrl && c.imageUrl.trim() ? { imageUrl: c.imageUrl.trim().slice(0, 500) } : {}),
    active: c.active !== false,
    ...(typeof c.deliveryFeeOverrideKES === 'number' &&
    Number.isFinite(c.deliveryFeeOverrideKES) &&
    c.deliveryFeeOverrideKES >= 0
      ? { deliveryFeeOverrideKES: Math.round(c.deliveryFeeOverrideKES) }
      : {}),
  }));

  const payload: ProductVariantConfig = {
    options: cleanedOptions,
    combinations: cleanedCombos,
    ...(config.defaultCombinationKey ? { defaultCombinationKey: config.defaultCombinationKey } : {}),
  };
  return JSON.parse(JSON.stringify(payload)) as ProductVariantConfig;
}
