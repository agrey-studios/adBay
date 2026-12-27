import { useMemo, useState } from 'react';
import {
  getEffectiveDisplayType,
  ProductVariantConfig,
  VariantOptionGroup,
} from '../../lib/variants';
import { resolveColorShade } from '../../utils/colorSwatches';

interface BuyerVariantSelectorProps {
  config: ProductVariantConfig;
  selected: Record<string, string>;
  onSelect: (optionName: string, value: string | '') => void;
  productImages: string[];
}

function isValueAvailable(
  config: ProductVariantConfig,
  groupName: string,
  value: string,
  selected: Record<string, string>
): boolean {
  if (config.combinations.length === 0) return true;
  return config.combinations.some((combo) => {
    if (combo.active === false) return false;
    if (combo.stock !== undefined && combo.stock <= 0) return false;
    if (combo.selections[groupName] !== value) return false;
    return Object.entries(selected).every(([k, v]) => {
      if (k === groupName || !v) return true;
      return combo.selections[k] === v;
    });
  });
}

function OptionGroupDropdown({
  group,
  config,
  selectedValue,
  selected,
  onSelect,
}: {
  group: VariantOptionGroup;
  config: ProductVariantConfig;
  selectedValue: string;
  selected: Record<string, string>;
  onSelect: (val: string) => void;
}) {
  const [search, setSearch] = useState('');
  const searchable = group.values.length > 8;
  const filteredValues = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return group.values;
    return group.values.filter((v) => v.toLowerCase().includes(q));
  }, [group.values, search]);

  return (
    <div className="space-y-1">
      {searchable && (
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${group.name}...`}
          className="w-full h-7 px-2 rounded-[6px] border border-slate-300 dark:border-white/20 bg-white dark:bg-[#1E1E1E] text-[11.5px] text-slate-900 dark:text-white focus:outline-none focus:border-[#15803D]"
        />
      )}
      <select
        aria-label={group.name}
        value={selectedValue}
        onChange={(e) => onSelect(e.target.value)}
        className="w-full h-8 px-2.5 rounded-[6px] border border-slate-300 dark:border-white/20 bg-white dark:bg-[#1E1E1E] text-[12px] font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-[#15803D]"
      >
        <option value="">Select {group.name}</option>
        {filteredValues.map((opt) => {
          const avail = isValueAvailable(config, group.name, opt, selected);
          return (
            <option key={opt} value={opt}>
              {opt}
              {!avail ? ' (Unavailable)' : ''}
            </option>
          );
        })}
      </select>
    </div>
  );
}

export function BuyerVariantSelector({
  config,
  selected,
  onSelect,
  productImages,
}: BuyerVariantSelectorProps) {
  return (
    <div className="space-y-[6px] lg:space-y-2 rounded-[8px] bg-slate-50/75 dark:bg-[#242424]/70 border border-slate-200/70 dark:border-white/10 p-2">
      {config.options.map((group) => {
        const currentVal = selected[group.name] || '';
        const mode = getEffectiveDisplayType(group);

        return (
          <div key={group.id}>
            <p className="text-[12px] font-bold text-slate-900 dark:text-white mb-1">
              {group.name}:{' '}
              {currentVal ? (
                <span className="font-semibold text-slate-700 dark:text-[#D4D4D4]">{currentVal}</span>
              ) : (
                <span className="font-semibold text-[#EA580C] dark:text-[#FB923C]">
                  Select {group.name}
                </span>
              )}
            </p>

            {mode === 'dropdown' ? (
              <OptionGroupDropdown
                group={group}
                config={config}
                selectedValue={currentVal}
                selected={selected}
                onSelect={(val) => onSelect(group.name, val)}
              />
            ) : mode === 'image' ? (
              <div className="flex flex-wrap gap-[5px]">
                {group.values.map((opt) => {
                  const active = currentVal === opt;
                  const avail = isValueAvailable(config, group.name, opt, selected);
                  const imgSrc = group.imageMap?.[opt] || productImages[0] || '';
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onSelect(group.name, active ? '' : opt)}
                      className={`p-1 pr-2 rounded-[8px] border text-[11.5px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? 'border-[#15803D] bg-[#E6F4EA] text-[#15803D] dark:border-[#4ADE80] dark:bg-[#15803D]/25 dark:text-[#4ADE80] ring-1 ring-[#15803D]/25'
                          : 'border-slate-300 dark:border-white/20 bg-white dark:bg-[#1E1E1E] text-slate-800 dark:text-[#D4D4D4] hover:border-[#15803D]'
                      } ${!avail ? 'opacity-50 line-through' : ''}`}
                    >
                      {imgSrc && (
                        <img
                          src={imgSrc}
                          alt={opt}
                          className="w-6 h-6 rounded object-cover border border-black/10 shrink-0"
                        />
                      )}
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-wrap gap-[5px]">
                {group.values.map((opt) => {
                  const active = currentVal === opt;
                  const avail = isValueAvailable(config, group.name, opt, selected);
                  const shadeHex =
                    mode === 'swatch'
                      ? group.colorMap?.[opt] || resolveColorShade(group.name, opt)
                      : resolveColorShade(group.name, opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => onSelect(group.name, active ? '' : opt)}
                      className={`h-[24px] lg:h-[26px] ${shadeHex ? 'pl-1 pr-2' : 'px-2'} rounded-full border text-[11.5px] font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        active
                          ? 'border-[#15803D] bg-[#E6F4EA] text-[#15803D] dark:border-[#4ADE80] dark:bg-[#15803D]/25 dark:text-[#4ADE80] ring-1 ring-[#15803D]/25'
                          : 'border-slate-300 dark:border-white/20 bg-white dark:bg-[#1E1E1E] text-slate-800 dark:text-[#D4D4D4] hover:border-[#15803D] dark:hover:text-white'
                      } ${!avail ? 'opacity-50 line-through' : ''}`}
                    >
                      {shadeHex && (
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: shadeHex }}
                          className="w-3.5 h-3.5 rounded-full border border-black/20 dark:border-white/30 shrink-0 shadow-inner"
                        />
                      )}
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
