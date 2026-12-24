import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, Search } from 'lucide-react';
import {
  DELIVERY_COUNTY_NAMES,
  getTownsForDeliveryCounty,
  normalizeDeliveryCounty,
} from '../../data/deliveryLocations.js';

interface SearchableDropdownProps {
  id?: string;
  label: string;
  required?: boolean;
  value: string;
  options: string[];
  placeholder: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  onChange: (nextValue: string) => void;
  emptyMessage?: string;
}

function SearchableDropdown({
  id,
  label,
  required = false,
  value,
  options,
  placeholder,
  searchPlaceholder = 'Search...',
  disabled = false,
  onChange,
  emptyMessage = 'No matches found',
}: SearchableDropdownProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    if (disabled && open) {
      setOpen(false);
      setQuery('');
    }
  }, [disabled, open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <div ref={containerRef} className="relative flex flex-col gap-[3px] min-w-0">
      <label
        htmlFor={id}
        className="block text-[12px] font-semibold text-slate-900 dark:text-white leading-tight"
      >
        {label}
        {required ? ' *' : ''}
      </label>
      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          setOpen((prev) => !prev);
          setQuery('');
        }}
        className={`w-full h-[38px] px-[8px] py-[5px] pr-7 rounded-[8px] border border-[#E5E7EB] dark:border-white/15 bg-white dark:bg-[#242424] text-[12px] text-left flex items-center justify-between gap-[5px] relative transition-colors focus:outline-none focus:border-[#00C853] ${
          disabled
            ? 'opacity-55 cursor-not-allowed bg-slate-100 dark:bg-[#1E1E1E]'
            : 'cursor-pointer hover:border-slate-300 dark:hover:border-white/25'
        } ${value ? 'text-slate-900 dark:text-white font-medium' : 'text-[#6B7280] dark:text-[#A3A3A3]'}`}
      >
        <span className="truncate">{value || placeholder}</span>
        <ChevronDown
          className={`w-[14px] h-[14px] text-[#6B7280] dark:text-[#A3A3A3] shrink-0 absolute right-[8px] top-1/2 -translate-y-1/2 pointer-events-none transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-[3px] z-50 rounded-[8px] border border-[#E5E7EB] dark:border-white/15 bg-white dark:bg-[#1E1E1E] shadow-xl overflow-hidden">
          <div className="p-[5px] border-b border-[#E5E7EB] dark:border-white/10 relative">
            <Search className="w-[14px] h-[14px] text-[#6B7280] absolute left-[11px] top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={searchPlaceholder}
              className="w-full h-[32px] pl-[28px] pr-[8px] rounded-[6px] border border-[#E5E7EB] dark:border-white/15 bg-[#F9FAFB] dark:bg-[#242424] text-[12px] text-slate-900 dark:text-white placeholder:text-[#6B7280] focus:outline-none focus:border-[#00C853]"
            />
          </div>
          <ul
            role="listbox"
            className="max-h-[200px] overflow-y-auto p-[3px] divide-y divide-transparent"
          >
            {filtered.length === 0 ? (
              <li className="px-[8px] py-[7px] text-[12px] text-[#6B7280] dark:text-[#A3A3A3] text-center">
                {emptyMessage}
              </li>
            ) : (
              filtered.map((opt) => {
                const selected = opt === value;
                return (
                  <li key={opt}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        onChange(opt);
                        setOpen(false);
                        setQuery('');
                      }}
                      className={`w-full text-left px-[8px] py-[6px] rounded-[6px] text-[12px] transition-colors cursor-pointer ${
                        selected
                          ? 'bg-[#00C853]/15 text-[#15803D] dark:text-[#4ADE80] font-bold'
                          : 'text-slate-900 dark:text-white hover:bg-[#F3F4F6] dark:hover:bg-[#2A2A2A]'
                      }`}
                    >
                      {opt}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

interface DeliveryLocationCascadeProps {
  county: string;
  town: string;
  onCountyChange: (county: string) => void;
  onTownChange: (town: string) => void;
  countyLabel?: string;
  townLabel?: string;
  countyId?: string;
  townId?: string;
  required?: boolean;
  error?: string;
  supportLinkTo?: string;
  layout?: 'grid' | 'stack';
}

export function DeliveryLocationCascade({
  county,
  town,
  onCountyChange,
  onTownChange,
  countyLabel = 'County',
  townLabel = 'Town',
  countyId = 'delivery-county-select',
  townId = 'delivery-town-select',
  required = true,
  error,
  supportLinkTo = '/page/contact-us',
  layout = 'grid',
}: DeliveryLocationCascadeProps) {
  const canonicalCounty = normalizeDeliveryCounty(county);
  const validCounty = DELIVERY_COUNTY_NAMES.includes(canonicalCounty) ? canonicalCounty : '';
  const towns = useMemo(
    () => (validCounty ? getTownsForDeliveryCounty(validCounty) : []),
    [validCounty]
  );

  const handleCountySelect = (nextCounty: string) => {
    onCountyChange(nextCounty);
    onTownChange('');
  };

  return (
    <div className="space-y-[5px]">
      <div className={layout === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 gap-[5px]' : 'space-y-[5px]'}>
        <SearchableDropdown
          id={countyId}
          label={countyLabel}
          required={required}
          value={validCounty}
          options={DELIVERY_COUNTY_NAMES}
          placeholder="Select County"
          searchPlaceholder="Search county..."
          onChange={handleCountySelect}
          emptyMessage="County not found"
        />

        <SearchableDropdown
          id={townId}
          label={townLabel}
          required={required}
          value={town}
          options={towns}
          placeholder="Select Town"
          searchPlaceholder="Search town..."
          disabled={!validCounty}
          onChange={onTownChange}
          emptyMessage="No matching town in this county"
        />
      </div>

      <p className="text-[12px] text-[#6B7280] dark:text-[#A3A3A3] leading-snug">
        Town not in delivery area?{' '}
        <Link
          to={supportLinkTo}
          className="font-semibold text-[#15803D] dark:text-[#4ADE80] hover:underline"
        >
          Contact support
        </Link>
      </p>

      {error && (
        <p role="alert" className="text-[12px] font-semibold text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
