import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookmarkPlus,
  Download,
  Layers,
  Plus,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { ProductVariation } from '../../types/marketplace';
import {
  bulkCopyDown,
  bulkSetAllPrice,
  bulkSetAllStock,
  bulkSetPriceByOptionValue,
  cloneTemplateToListingOptions,
  exportVariantsToCsv,
  generateVariantCombinations,
  importVariantsFromCsv,
  makeVariantOptionId,
  makeVariantTemplateId,
  SellerVariantTemplate,
  shouldWarnTooManyCombinations,
  VARIANT_DISPLAY_TYPE_OPTIONS,
  VariantCombination,
  VariantDisplayType,
  VariantOptionGroup,
} from '../../lib/variants';
import { formatKES } from '../../utils/format';

interface VariantBuilderSectionProps {
  categoryId: string;
  presets: ProductVariation[];
  productImages: string[];
  options: VariantOptionGroup[];
  combinations: VariantCombination[];
  defaultCombinationKey?: string;
  templates: SellerVariantTemplate[];
  onChange: (next: {
    options: VariantOptionGroup[];
    combinations: VariantCombination[];
    defaultCombinationKey?: string;
  }) => void;
  onSaveTemplates: (nextTemplates: SellerVariantTemplate[]) => Promise<void> | void;
  onNotify: (text: string, type?: 'success' | 'error' | 'info') => void;
  inputClass: string;
  sectionClass: string;
  softWarningConfirmed: boolean;
  onConfirmSoftWarning: (confirmed: boolean) => void;
}

const ROWS_PER_PAGE = 25;

export function VariantBuilderSection({
  categoryId,
  presets,
  productImages,
  options,
  combinations,
  defaultCombinationKey,
  templates,
  onChange,
  onSaveTemplates,
  onNotify,
  inputClass,
  sectionClass,
  softWarningConfirmed,
  onConfirmSoftWarning,
}: VariantBuilderSectionProps) {
  const [valueInputs, setValueInputs] = useState<Record<string, string>>({});
  const [templateName, setTemplateName] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [showTemplateInput, setShowTemplateInput] = useState(false);

  // Bulk tool inputs (never prefilled)
  const [bulkPrice, setBulkPrice] = useState('');
  const [bulkStock, setBulkStock] = useState('');
  const [bulkOptName, setBulkOptName] = useState('');
  const [bulkOptVal, setBulkOptVal] = useState('');
  const [bulkMode, setBulkMode] = useState<'set' | 'add'>('set');
  const [bulkOptAmount, setBulkOptAmount] = useState('');

  // Matrix pagination & search so 240+ combos stay instant
  const [matrixSearch, setMatrixSearch] = useState('');
  const [page, setPage] = useState(0);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const warningInfo = useMemo(() => shouldWarnTooManyCombinations(options), [options]);

  const applyOptionsUpdate = (
    nextOptions: VariantOptionGroup[],
    prevCombos: VariantCombination[] = combinations
  ) => {
    const nextCombos = generateVariantCombinations(nextOptions, prevCombos);
    const nextDefault =
      defaultCombinationKey && nextCombos.some((c) => c.key === defaultCombinationKey)
        ? defaultCombinationKey
        : nextCombos[0]?.key;
    onConfirmSoftWarning(false);
    onChange({ options: nextOptions, combinations: nextCombos, defaultCombinationKey: nextDefault });
  };

  const handleAddOptionGroup = () => {
    const newGroup: VariantOptionGroup = {
      id: makeVariantOptionId(),
      name: '',
      values: [],
      displayType: 'chips',
    };
    onChange({
      options: [...options, newGroup],
      combinations,
      defaultCombinationKey,
    });
  };

  const handleAddPresetChip = (preset: ProductVariation) => {
    const exists = options.some((o) => o.name.trim().toLowerCase() === preset.name.toLowerCase());
    if (exists) {
      onNotify(`"${preset.name}" is already added — you can edit it below.`, 'info');
      return;
    }
    const newGroup: VariantOptionGroup = {
      id: makeVariantOptionId(),
      name: preset.name,
      values: [...preset.options],
      displayType: /colou?r/i.test(preset.name) ? 'swatch' : 'chips',
    };
    applyOptionsUpdate([...options, newGroup]);
  };

  const handleRenameOption = (groupId: string, nextName: string) => {
    const oldGroup = options.find((g) => g.id === groupId);
    const oldName = oldGroup?.name || '';
    const nextOptions = options.map((g) => (g.id === groupId ? { ...g, name: nextName } : g));
    const remappedCombos = combinations.map((c) => {
      if (!oldName || oldName === nextName) return c;
      const sels = { ...c.selections };
      if (oldName in sels) {
        sels[nextName] = sels[oldName];
        delete sels[oldName];
      }
      return { ...c, selections: sels };
    });
    const nextCombos = generateVariantCombinations(nextOptions, remappedCombos);
    onChange({
      options: nextOptions,
      combinations: nextCombos,
      defaultCombinationKey: nextCombos.some((c) => c.key === defaultCombinationKey)
        ? defaultCombinationKey
        : nextCombos[0]?.key,
    });
  };

  const handleMoveOption = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= options.length) return;
    const copy = [...options];
    [copy[idx], copy[target]] = [copy[target], copy[idx]];
    applyOptionsUpdate(copy);
  };

  const handleRemoveOption = (groupId: string) => {
    const nextOptions = options.filter((g) => g.id !== groupId);
    applyOptionsUpdate(nextOptions);
  };

  const handleAddValues = (groupId: string) => {
    const raw = (valueInputs[groupId] || '').trim();
    if (!raw) return;
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length === 0) return;
    const nextOptions = options.map((g) =>
      g.id === groupId ? { ...g, values: Array.from(new Set([...g.values, ...parts])) } : g
    );
    setValueInputs((prev) => ({ ...prev, [groupId]: '' }));
    applyOptionsUpdate(nextOptions);
  };

  const handleMoveValue = (groupId: string, valIdx: number, dir: -1 | 1) => {
    const nextOptions = options.map((g) => {
      if (g.id !== groupId) return g;
      const target = valIdx + dir;
      if (target < 0 || target >= g.values.length) return g;
      const vals = [...g.values];
      [vals[valIdx], vals[target]] = [vals[target], vals[valIdx]];
      return { ...g, values: vals };
    });
    applyOptionsUpdate(nextOptions);
  };

  const handleRemoveValue = (groupId: string, valIdx: number) => {
    const nextOptions = options.map((g) =>
      g.id === groupId ? { ...g, values: g.values.filter((_, i) => i !== valIdx) } : g
    );
    applyOptionsUpdate(nextOptions);
  };

  const handleUpdateCombo = (comboKey: string, patch: Partial<VariantCombination>) => {
    const nextCombos = combinations.map((c) => (c.key === comboKey ? { ...c, ...patch } : c));
    onChange({ options, combinations: nextCombos, defaultCombinationKey });
  };

  const handleSaveTemplate = async () => {
    const cleanName = templateName.trim();
    if (cleanName.length < 2) {
      onNotify('Enter a template name (e.g. My Laptop Options).', 'error');
      return;
    }
    const validOpts = options.filter((g) => g.name.trim() && g.values.length > 0);
    if (validOpts.length === 0) {
      onNotify('Add at least one option group with values before saving a template.', 'error');
      return;
    }
    const tpl: SellerVariantTemplate = {
      id: makeVariantTemplateId(),
      name: cleanName.slice(0, 80),
      categoryId,
      options: validOpts.map((g) => ({
        ...g,
        id: makeVariantOptionId(),
        values: [...g.values],
        ...(g.colorMap ? { colorMap: { ...g.colorMap } } : {}),
        ...(g.imageMap ? { imageMap: { ...g.imageMap } } : {}),
      })),
      defaultRules: combinations.slice(0, 300).map((c) => ({
        key: c.key,
        ...(c.priceKES > 0 ? { priceKES: c.priceKES } : {}),
        ...(typeof c.stock === 'number' ? { stock: c.stock } : {}),
        ...(c.sku ? { sku: c.sku } : {}),
        active: c.active,
        ...(typeof c.deliveryFeeOverrideKES === 'number'
          ? { deliveryFeeOverrideKES: c.deliveryFeeOverrideKES }
          : {}),
      })),
      updatedAt: Date.now(),
    };
    const nextTemplates = [tpl, ...templates.filter((t) => t.name.toLowerCase() !== cleanName.toLowerCase())];
    await onSaveTemplates(nextTemplates);
    setTemplateName('');
    setShowTemplateInput(false);
    setSelectedTemplateId(tpl.id);
    onNotify(`Saved template "${tpl.name}"`);
  };

  const handleLoadTemplate = () => {
    const tpl = templates.find((t) => t.id === selectedTemplateId);
    if (!tpl) {
      onNotify('Select a saved template first.', 'error');
      return;
    }
    const cloned = cloneTemplateToListingOptions(tpl);
    onConfirmSoftWarning(false);
    onChange({
      options: cloned.options,
      combinations: cloned.combinations,
      defaultCombinationKey: cloned.combinations[0]?.key,
    });
    setPage(0);
    onNotify(`Loaded "${tpl.name}" — edits here won't change the saved template.`);
  };

  const handleDeleteTemplate = async () => {
    const tpl = templates.find((t) => t.id === selectedTemplateId);
    if (!tpl) return;
    await onSaveTemplates(templates.filter((t) => t.id !== tpl.id));
    setSelectedTemplateId('');
    onNotify(`Removed template "${tpl.name}"`);
  };

  const handleExportCsv = () => {
    if (combinations.length === 0) {
      onNotify('Add options and values first to export CSV.', 'error');
      return;
    }
    const csv = exportVariantsToCsv(options, combinations);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `adbay-variants-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${combinations.length} combinations to CSV`);
  };

  const handleImportCsvFile = async (file: File | null) => {
    if (!file) return;
    const text = await file.text();
    const res = importVariantsFromCsv(text, options, combinations);
    if (res.error) {
      onNotify(res.error, 'error');
      return;
    }
    onChange({ options, combinations: res.combinations, defaultCombinationKey });
    onNotify(`Imported CSV — updated ${res.updatedCount} combination(s).`);
  };

  const activeOptForBulk = options.find((g) => g.name === bulkOptName) || options[0];
  const filteredCombos = useMemo(() => {
    const q = matrixSearch.trim().toLowerCase();
    if (!q) return combinations;
    return combinations.filter(
      (c) =>
        c.key.toLowerCase().includes(q) ||
        (c.sku || '').toLowerCase().includes(q)
    );
  }, [combinations, matrixSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredCombos.length / ROWS_PER_PAGE));
  const safePage = Math.min(page, totalPages - 1);
  const pageCombos = filteredCombos.slice(safePage * ROWS_PER_PAGE, (safePage + 1) * ROWS_PER_PAGE);

  return (
    <section className={sectionClass}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-white/10 pb-2.5">
        <div className="flex items-center gap-2">
          <Layers className="w-4 h-4 text-[#15803D] dark:text-[#1DB954]" />
          <h3 className="text-[14px] font-bold text-slate-900 dark:text-white">
            5. Product Variants &amp; Options ({options.length} groups · {combinations.length} combinations)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowTemplateInput((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 hover:bg-slate-100 dark:bg-[#242424] text-[12px] font-semibold text-slate-800 dark:text-white"
          >
            <BookmarkPlus className="w-3.5 h-3.5 text-[#15803D] dark:text-[#1DB954]" />
            <span>Save Template</span>
          </button>
          <button
            type="button"
            onClick={handleAddOptionGroup}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[6px] bg-slate-100 hover:bg-slate-200 dark:bg-[#242424] dark:hover:bg-[#2A2A2A] text-[12px] font-semibold text-slate-900 dark:text-white"
          >
            <Plus className="w-3.5 h-3.5 text-[#1DB954]" />
            <span>Add Option</span>
          </button>
        </div>
      </div>

      {/* Templates Bar */}
      {(templates.length > 0 || showTemplateInput) && (
        <div className="p-2.5 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2 text-[12px]">
          {templates.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-slate-700 dark:text-[#D4D4D4]">Saved Templates:</span>
              <select
                value={selectedTemplateId}
                onChange={(e) => setSelectedTemplateId(e.target.value)}
                className={`h-8 text-[12px] bg-white dark:bg-[#181818] ${inputClass}`}
              >
                <option value="">Choose template...</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.options.length} options)
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleLoadTemplate}
                className="px-2.5 h-8 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black font-bold text-[11.5px]"
              >
                Load
              </button>
              {selectedTemplateId && (
                <button
                  type="button"
                  onClick={handleDeleteTemplate}
                  className="px-2 h-8 rounded-[6px] border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 font-semibold text-[11.5px]"
                >
                  Delete
                </button>
              )}
            </div>
          )}
          {showTemplateInput && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                value={templateName}
                onChange={(e) => setTemplateName(e.target.value)}
                placeholder="Template name (e.g. My Laptop Options)"
                className={`flex-1 min-w-[200px] h-8 text-[12px] bg-white dark:bg-[#181818] ${inputClass}`}
              />
              <button
                type="button"
                onClick={handleSaveTemplate}
                className="px-3 h-8 rounded-[6px] bg-[#15803D] text-white font-bold text-[11.5px]"
              >
                Save Copy
              </button>
              <button
                type="button"
                onClick={() => setShowTemplateInput(false)}
                className="px-2 h-8 rounded-[6px] text-slate-500 hover:text-slate-800 dark:hover:text-white text-[11.5px]"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}

      {/* Optional Quick-Add Category Preset Chips */}
      {presets.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11.5px] text-slate-500 dark:text-[#B3B3B3]">
            Quick-add suggestions (optional, editable):
          </span>
          {presets.map((preset) => (
            <button
              key={preset.name}
              type="button"
              onClick={() => handleAddPresetChip(preset)}
              className="px-2.5 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-slate-50 hover:border-[#1DB954] dark:bg-[#242424] text-[11.5px] font-semibold text-slate-800 dark:text-white"
            >
              + {preset.name} ({preset.options.slice(0, 3).join(', ')})
            </button>
          ))}
        </div>
      )}

      {/* Option Groups Builder */}
      {options.length === 0 ? (
        <p className="text-[12px] text-slate-500 dark:text-[#B3B3B3]">
          Optional: click <strong>+ Add Option</strong> to create your own option groups (e.g. Storage, Engraving, Colour, Size) or pick a quick-add suggestion above. No platform limit.
        </p>
      ) : (
        <div className="space-y-3">
          {options.map((group, gIdx) => (
            <div
              key={group.id}
              className="p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2.5"
            >
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    aria-label="Move option up"
                    disabled={gIdx === 0}
                    onClick={() => handleMoveOption(gIdx, -1)}
                    className="p-1 rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] disabled:opacity-35"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Move option down"
                    disabled={gIdx === options.length - 1}
                    onClick={() => handleMoveOption(gIdx, 1)}
                    className="p-1 rounded border border-slate-200 dark:border-white/10 bg-white dark:bg-[#181818] disabled:opacity-35"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  value={group.name}
                  onChange={(e) => handleRenameOption(group.id, e.target.value)}
                  placeholder="Option name (e.g. Storage, Engraving, My Option)"
                  className={`flex-1 min-w-[160px] bg-white dark:bg-[#181818] font-semibold ${inputClass}`}
                />
                <select
                  aria-label="Display type"
                  value={group.displayType}
                  onChange={(e) => {
                    const dt = e.target.value as VariantDisplayType;
                    const nextOptions = options.map((g) =>
                      g.id === group.id ? { ...g, displayType: dt } : g
                    );
                    onChange({ options: nextOptions, combinations, defaultCombinationKey });
                  }}
                  className={`w-[140px] bg-white dark:bg-[#181818] text-[12px] ${inputClass}`}
                >
                  {VARIANT_DISPLAY_TYPE_OPTIONS.map((dt) => (
                    <option key={dt.value} value={dt.value}>
                      {dt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleRemoveOption(group.id)}
                  className="px-2.5 h-9 rounded-[6px] border border-red-200 dark:border-red-500/30 text-red-600 dark:text-red-400 text-[12px] font-semibold hover:bg-red-50 dark:hover:bg-red-500/10"
                >
                  Remove
                </button>
              </div>

              {/* Values list with reorder, swatch color, and image button controls */}
              <div className="flex flex-wrap gap-1.5">
                {group.values.map((val, vIdx) => (
                  <div
                    key={`${val}_${vIdx}`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] bg-white dark:bg-[#181818] border border-slate-200 dark:border-white/15 text-[12px] font-medium text-slate-800 dark:text-white"
                  >
                    <button
                      type="button"
                      disabled={vIdx === 0}
                      aria-label={`Move ${val} left`}
                      onClick={() => handleMoveValue(group.id, vIdx, -1)}
                      className="text-slate-400 hover:text-slate-700 disabled:opacity-25"
                    >
                      <ArrowLeft className="w-3 h-3" />
                    </button>
                    {group.displayType === 'swatch' && (
                      <input
                        type="color"
                        aria-label={`Color for ${val}`}
                        value={group.colorMap?.[val] || '#15803d'}
                        onChange={(e) => {
                          const nextOptions = options.map((g) =>
                            g.id === group.id
                              ? { ...g, colorMap: { ...(g.colorMap || {}), [val]: e.target.value } }
                              : g
                          );
                          onChange({ options: nextOptions, combinations, defaultCombinationKey });
                        }}
                        className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
                      />
                    )}
                    <span>{val}</span>
                    {group.displayType === 'image' && (
                      <select
                        aria-label={`Image for ${val}`}
                        value={group.imageMap?.[val] || ''}
                        onChange={(e) => {
                          const nextOptions = options.map((g) =>
                            g.id === group.id
                              ? { ...g, imageMap: { ...(g.imageMap || {}), [val]: e.target.value } }
                              : g
                          );
                          onChange({ options: nextOptions, combinations, defaultCombinationKey });
                        }}
                        className="h-5 text-[10.5px] rounded border border-slate-200 dark:border-white/15 bg-slate-50 dark:bg-[#242424] px-1 max-w-[90px]"
                      >
                        <option value="">No img</option>
                        {productImages.map((img, ii) => (
                          <option key={`${img}_${ii}`} value={img}>
                            Photo {ii + 1}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      type="button"
                      disabled={vIdx === group.values.length - 1}
                      aria-label={`Move ${val} right`}
                      onClick={() => handleMoveValue(group.id, vIdx, 1)}
                      className="text-slate-400 hover:text-slate-700 disabled:opacity-25"
                    >
                      <ArrowRight className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${val}`}
                      onClick={() => handleRemoveValue(group.id, vIdx)}
                      className="text-slate-400 hover:text-red-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={valueInputs[group.id] || ''}
                  onChange={(e) => setValueInputs((prev) => ({ ...prev, [group.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddValues(group.id);
                    }
                  }}
                  placeholder="Add values (comma-separated, e.g. 500GB, 1TB, 2TB or press Enter)"
                  className={`flex-1 bg-white dark:bg-[#181818] ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => handleAddValues(group.id)}
                  className="px-3 h-9 rounded-[6px] bg-[#1DB954] hover:bg-[#1ED760] text-black text-[12px] font-bold"
                >
                  Add
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Soft Warning Banner when > 100 combinations (Seller CAN continue) */}
      {warningInfo.warn && (
        <div className="p-3 rounded-[8px] border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 flex flex-wrap items-center justify-between gap-2 text-[12px] text-amber-900 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
            <span>{warningInfo.message}</span>
          </div>
          <label className="inline-flex items-center gap-1.5 font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={softWarningConfirmed}
              onChange={(e) => onConfirmSoftWarning(e.target.checked)}
              className="accent-[#15803D]"
            />
            <span>Continue with {warningInfo.count} combinations</span>
          </label>
        </div>
      )}

      {/* Bulk Tools & Combinations Matrix */}
      {combinations.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-white/10">
          {/* Bulk Tools */}
          <div className="p-3 rounded-[8px] bg-slate-50 dark:bg-[#242424] border border-slate-200 dark:border-white/10 space-y-2.5 text-[12px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-900 dark:text-white">Bulk Tools</span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onChange({
                      options,
                      combinations: bulkCopyDown(combinations, 'priceKES'),
                      defaultCombinationKey,
                    });
                    onNotify('Copied row 1 price down to all combinations');
                  }}
                  className="px-2 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-[11px] font-semibold"
                >
                  Copy Down Price
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChange({
                      options,
                      combinations: bulkCopyDown(combinations, 'stock'),
                      defaultCombinationKey,
                    });
                    onNotify('Copied row 1 stock down to all combinations');
                  }}
                  className="px-2 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-[11px] font-semibold"
                >
                  Copy Down Stock
                </button>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-[11px] font-semibold"
                >
                  <Download className="w-3 h-3" /> Export CSV
                </button>
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-[6px] border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-[11px] font-semibold"
                >
                  <Upload className="w-3 h-3" /> Import CSV
                </button>
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    void handleImportCsvFile(e.target.files?.[0] || null);
                    e.currentTarget.value = '';
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              <div className="flex gap-1">
                <input
                  type="number"
                  min={0}
                  value={bulkPrice}
                  onChange={(e) => setBulkPrice(e.target.value)}
                  placeholder="All price (KES)"
                  className={`flex-1 min-w-0 h-8 text-[12px] bg-white dark:bg-[#181818] tabular-nums ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => {
                    const p = Number(bulkPrice);
                    if (!(p > 0)) {
                      onNotify('Enter a valid price > 0', 'error');
                      return;
                    }
                    onChange({
                      options,
                      combinations: bulkSetAllPrice(combinations, p),
                      defaultCombinationKey,
                    });
                    onNotify(`Set all prices to ${formatKES(p)}`);
                  }}
                  className="px-2.5 h-8 rounded-[6px] bg-[#1DB954] text-black font-bold text-[11px]"
                >
                  Apply
                </button>
              </div>

              <div className="flex gap-1">
                <input
                  type="number"
                  min={0}
                  value={bulkStock}
                  onChange={(e) => setBulkStock(e.target.value)}
                  placeholder="All stock qty"
                  className={`flex-1 min-w-0 h-8 text-[12px] bg-white dark:bg-[#181818] tabular-nums ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (bulkStock.trim() === '') return;
                    const s = Math.max(0, Math.floor(Number(bulkStock) || 0));
                    onChange({
                      options,
                      combinations: bulkSetAllStock(combinations, s),
                      defaultCombinationKey,
                    });
                    onNotify(`Set all stock to ${s}`);
                  }}
                  className="px-2.5 h-8 rounded-[6px] bg-[#1DB954] text-black font-bold text-[11px]"
                >
                  Apply
                </button>
              </div>

              <div className="flex gap-1 sm:col-span-2">
                <select
                  value={activeOptForBulk?.name || ''}
                  onChange={(e) => {
                    setBulkOptName(e.target.value);
                    setBulkOptVal('');
                  }}
                  className={`flex-1 min-w-0 h-8 text-[11.5px] bg-white dark:bg-[#181818] ${inputClass}`}
                >
                  {options
                    .filter((g) => g.name.trim() && g.values.length > 0)
                    .map((g) => (
                      <option key={g.id} value={g.name}>
                        {g.name}
                      </option>
                    ))}
                </select>
                <select
                  value={bulkOptVal || activeOptForBulk?.values[0] || ''}
                  onChange={(e) => setBulkOptVal(e.target.value)}
                  className={`flex-1 min-w-0 h-8 text-[11.5px] bg-white dark:bg-[#181818] ${inputClass}`}
                >
                  {(activeOptForBulk?.values || []).map((val) => (
                    <option key={val} value={val}>
                      {val}
                    </option>
                  ))}
                </select>
                <select
                  value={bulkMode}
                  onChange={(e) => setBulkMode(e.target.value as 'set' | 'add')}
                  className={`w-[72px] h-8 text-[11.5px] bg-white dark:bg-[#181818] ${inputClass}`}
                >
                  <option value="set">Set =</option>
                  <option value="add">Add +</option>
                </select>
                <input
                  type="number"
                  value={bulkOptAmount}
                  onChange={(e) => setBulkOptAmount(e.target.value)}
                  placeholder="KES"
                  className={`w-[86px] h-8 text-[11.5px] bg-white dark:bg-[#181818] tabular-nums ${inputClass}`}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!activeOptForBulk) return;
                    const chosenVal = bulkOptVal || activeOptForBulk.values[0];
                    if (!chosenVal || bulkOptAmount.trim() === '') return;
                    const amt = Number(bulkOptAmount);
                    if (!Number.isFinite(amt)) return;
                    onChange({
                      options,
                      combinations: bulkSetPriceByOptionValue(
                        combinations,
                        activeOptForBulk.name,
                        chosenVal,
                        amt,
                        bulkMode
                      ),
                      defaultCombinationKey,
                    });
                    onNotify(
                      bulkMode === 'add'
                        ? `Added ${amt >= 0 ? '+' : ''}${formatKES(amt)} to all ${chosenVal}`
                        : `Set all ${chosenVal} to ${formatKES(amt)}`
                    );
                  }}
                  className="px-2.5 h-8 rounded-[6px] bg-[#15803D] text-white font-bold text-[11px] shrink-0"
                >
                  Run
                </button>
              </div>
            </div>
          </div>

          {/* Search & Pagination Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <input
              type="text"
              value={matrixSearch}
              onChange={(e) => {
                setMatrixSearch(e.target.value);
                setPage(0);
              }}
              placeholder={`Search ${combinations.length} combinations...`}
              className={`w-full sm:w-64 h-8 text-[12px] ${inputClass}`}
            />
            {totalPages > 1 && (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-white/15 disabled:opacity-40"
                >
                  Prev
                </button>
                <span className="tabular-nums text-slate-600 dark:text-[#B3B3B3]">
                  Page {safePage + 1} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages - 1}
                  onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                  className="px-2 py-1 rounded border border-slate-200 dark:border-white/15 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            )}
          </div>

          {/* Combinations Table */}
          <div className="overflow-x-auto border border-slate-200 dark:border-white/10 rounded-[8px]">
            <table className="w-full text-left text-[12px] border-collapse">
              <thead className="bg-slate-50 dark:bg-[#242424] text-slate-600 dark:text-[#B3B3B3]">
                <tr>
                  <th className="px-2 py-2 font-semibold whitespace-nowrap">Default</th>
                  <th className="px-2 py-2 font-semibold">Combination</th>
                  <th className="px-2 py-2 font-semibold whitespace-nowrap">Price (KES) *</th>
                  <th className="px-2 py-2 font-semibold whitespace-nowrap">Stock</th>
                  <th className="px-2 py-2 font-semibold whitespace-nowrap">SKU</th>
                  <th className="px-2 py-2 font-semibold whitespace-nowrap">Image</th>
                  <th className="px-2 py-2 font-semibold whitespace-nowrap">Delivery Override</th>
                  <th className="px-2 py-2 font-semibold whitespace-nowrap">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                {pageCombos.map((combo) => {
                  const isDefault = defaultCombinationKey === combo.key;
                  const label = options
                    .map((g) => combo.selections[g.name])
                    .filter(Boolean)
                    .join(' / ');
                  return (
                    <tr
                      key={combo.key}
                      className={combo.active ? '' : 'opacity-60 bg-slate-50/70 dark:bg-[#202020]'}
                    >
                      <td className="px-2 py-1.5 text-center">
                        <button
                          type="button"
                          title="Show first on product page"
                          aria-label={`Set ${label} as default`}
                          onClick={() =>
                            onChange({
                              options,
                              combinations,
                              defaultCombinationKey: combo.key,
                            })
                          }
                          className={`p-1 rounded ${
                            isDefault
                              ? 'text-[#15803D] dark:text-[#1DB954]'
                              : 'text-slate-400 hover:text-slate-700 dark:hover:text-white'
                          }`}
                        >
                          <Star className="w-3.5 h-3.5" fill={isDefault ? 'currentColor' : 'none'} />
                        </button>
                      </td>
                      <td className="px-2 py-1.5 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {label || combo.key}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={combo.priceKES > 0 ? combo.priceKES : ''}
                          placeholder="KES"
                          onChange={(e) =>
                            handleUpdateCombo(combo.key, {
                              priceKES: Math.max(0, Math.round(Number(e.target.value) || 0)),
                            })
                          }
                          className="w-24 h-7 px-2 rounded border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={combo.stock ?? ''}
                          placeholder="Qty"
                          onChange={(e) =>
                            handleUpdateCombo(combo.key, {
                              stock:
                                e.target.value === ''
                                  ? undefined
                                  : Math.max(0, Math.floor(Number(e.target.value) || 0)),
                            })
                          }
                          className="w-16 h-7 px-2 rounded border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={combo.sku || ''}
                          placeholder="Optional"
                          onChange={(e) => handleUpdateCombo(combo.key, { sku: e.target.value })}
                          className="w-28 h-7 px-2 rounded border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] font-mono text-[11px]"
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <select
                          value={combo.imageUrl || ''}
                          onChange={(e) =>
                            handleUpdateCombo(combo.key, { imageUrl: e.target.value || undefined })
                          }
                          className="w-24 h-7 px-1 rounded border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] text-[11px]"
                        >
                          <option value="">Main</option>
                          {productImages.map((img, ii) => (
                            <option key={`${img}_${ii}`} value={img}>
                              Photo {ii + 1}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number"
                          min={0}
                          value={combo.deliveryFeeOverrideKES ?? ''}
                          placeholder="Optional"
                          onChange={(e) =>
                            handleUpdateCombo(combo.key, {
                              deliveryFeeOverrideKES:
                                e.target.value === ''
                                  ? undefined
                                  : Math.max(0, Math.round(Number(e.target.value) || 0)),
                            })
                          }
                          className="w-24 h-7 px-2 rounded border border-slate-200 dark:border-white/15 bg-white dark:bg-[#181818] tabular-nums"
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <input
                          type="checkbox"
                          checked={combo.active !== false}
                          onChange={(e) =>
                            handleUpdateCombo(combo.key, { active: e.target.checked })
                          }
                          className="accent-[#1DB954]"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
