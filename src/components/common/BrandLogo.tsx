import { useState } from 'react';
import { Brand } from '../../types/marketplace';

interface BrandVisual {
  bg: string;
  fg: string;
  monogram: string;
}

const BRAND_VISUALS: Record<string, BrandVisual> = {
  samsung: { bg: '#1428A0', fg: '#FFFFFF', monogram: 'S' },
  anker: { bg: '#00A9E0', fg: '#FFFFFF', monogram: 'A' },
  sony: { bg: '#111827', fg: '#FFFFFF', monogram: 'S' },
  aerofly: { bg: '#EA580C', fg: '#FFFFFF', monogram: 'AF' },
  'aurora-kitchen': { bg: '#0D9488', fg: '#FFFFFF', monogram: 'AK' },
  'botanica-ke': { bg: '#15803D', fg: '#FFFFFF', monogram: 'BK' },
  'altus-carry': { bg: '#78350F', fg: '#FFFFFF', monogram: 'AC' },
  probook: { bg: '#4F46E5', fg: '#FFFFFF', monogram: 'PB' },
};

const FALLBACK_COLORS = ['#0F766E', '#1D4ED8', '#7C3AED', '#B45309', '#BE123C', '#15803D'];

function getBrandVisual(brand: Pick<Brand, 'name' | 'slug'>): BrandVisual {
  const slugKey = (brand.slug || '').toLowerCase();
  if (BRAND_VISUALS[slugKey]) return BRAND_VISUALS[slugKey];

  const nameLower = brand.name.toLowerCase();
  for (const [k, v] of Object.entries(BRAND_VISUALS)) {
    if (nameLower.includes(k.replace('-', ' '))) return v;
  }

  const words = brand.name.trim().split(/\s+/).filter(Boolean);
  const monogram =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : brand.name.slice(0, 2).toUpperCase();
  let hash = 0;
  for (let i = 0; i < brand.name.length; i++) {
    hash = (hash * 31 + brand.name.charCodeAt(i)) | 0;
  }
  const bg = FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
  return { bg, fg: '#FFFFFF', monogram };
}

interface BrandLogoProps {
  brand: Pick<Brand, 'name' | 'slug' | 'logoUrl'>;
  size?: 'xs' | 'sm' | 'md';
}

export function BrandLogo({ brand, size = 'xs' }: BrandLogoProps) {
  const [imgError, setImgError] = useState(false);
  const visual = getBrandVisual(brand);

  const dims =
    size === 'md'
      ? 'w-11 h-11 text-[14px]'
      : size === 'sm'
      ? 'w-6 h-6 text-[9.5px]'
      : 'w-4 h-4 text-[7.5px]';

  if (brand.logoUrl && !imgError) {
    return (
      <img
        src={brand.logoUrl}
        alt={brand.name}
        onError={() => setImgError(true)}
        className={`${dims} rounded-full object-cover shrink-0 border border-slate-200 dark:border-white/15 bg-white`}
      />
    );
  }

  return (
    <span
      aria-hidden="true"
      style={{ backgroundColor: visual.bg, color: visual.fg }}
      className={`${dims} rounded-full font-display font-extrabold tracking-tighter inline-flex items-center justify-center shrink-0 ring-1 ring-black/10 dark:ring-white/15 select-none`}
    >
      {visual.monogram}
    </span>
  );
}
