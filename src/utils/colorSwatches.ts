export const COLOR_SHADE_MAP: Record<string, string> = {
  black: '#111827',
  'phantom black': '#0F172A',
  'space black': '#18181B',
  obsidian: '#1C1917',
  graphite: '#374151',
  charcoal: '#27272A',
  white: '#FFFFFF',
  'pearl white': '#F8FAFC',
  ivory: '#FFFFF0',
  cream: '#FFFDD0',
  silver: '#C0C0C0',
  titanium: '#878681',
  gray: '#6B7280',
  grey: '#6B7280',
  'space gray': '#4B5563',
  'space grey': '#4B5563',
  slate: '#64748B',
  blue: '#2563EB',
  'royal blue': '#1D4ED8',
  'sky blue': '#38BDF8',
  'light blue': '#7DD3FC',
  'dark blue': '#1E3A8A',
  'midnight blue': '#1E293B',
  navy: '#1E3A8A',
  cobalt: '#0047AB',
  teal: '#0D9488',
  cyan: '#06B6D4',
  turquoise: '#14B8A6',
  aqua: '#22D3EE',
  green: '#16A34A',
  'dark green': '#14532D',
  'forest green': '#166534',
  emerald: '#059669',
  olive: '#65A30D',
  sage: '#84A98C',
  mint: '#6EE7B7',
  lime: '#84CC16',
  red: '#DC2626',
  crimson: '#BE123C',
  maroon: '#7F1D1D',
  burgundy: '#881337',
  wine: '#722F37',
  coral: '#FB7185',
  pink: '#EC4899',
  rose: '#F43F5E',
  'rose gold': '#E0A899',
  blush: '#FBCFE8',
  magenta: '#D946EF',
  purple: '#7C3AED',
  violet: '#8B5CF6',
  lavender: '#C4B5FD',
  plum: '#6B21A8',
  yellow: '#EAB308',
  mustard: '#CA8A04',
  gold: '#D4AF37',
  champagne: '#F7E7CE',
  bronze: '#CD7F32',
  copper: '#B87333',
  brown: '#78350F',
  'dark brown': '#451A03',
  tan: '#D2B48C',
  beige: '#F5F5DC',
  khaki: '#BDB76B',
  sand: '#E6D3B3',
  camel: '#C19A6B',
  coffee: '#6F4E37',
  mocha: '#7B5B4A',
  orange: '#F97316',
  peach: '#FDBA74',
  terracotta: '#C2410C',
};

export function resolveColorShade(variationName: string, option: string): string | null {
  const cleanOpt = option.trim().toLowerCase();
  if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(cleanOpt)) return cleanOpt;
  if (COLOR_SHADE_MAP[cleanOpt]) return COLOR_SHADE_MAP[cleanOpt];

  const isColorGroup = /colou?r|shade|finish|tone|tint/i.test(variationName);
  if (!isColorGroup) return null;

  const entries = Object.entries(COLOR_SHADE_MAP).sort((a, b) => b[0].length - a[0].length);
  for (const [key, hex] of entries) {
    if (cleanOpt.includes(key)) return hex;
  }
  return null;
}
