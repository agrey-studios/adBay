import { Brand } from '../types/marketplace';

export interface OfficialBrandCompanyMeta {
  companyName: string;
  country: string;
  categoryFocus: string;
  description: string;
}

const BRAND_META_BY_SLUG: Record<string, OfficialBrandCompanyMeta> = {
  samsung: {
    companyName: 'Samsung Electronics Co., Ltd.',
    country: 'South Korea · East Africa Authorized',
    categoryFocus: 'Smartphones, 4K TVs & Appliances',
    description: 'Official consumer electronics, Galaxy 5G smartphones, and QLED smart displays with regional warranty.',
  },
  anker: {
    companyName: 'Anker Innovations Technology Co., Ltd.',
    country: 'Global · Authorized Distributor',
    categoryFocus: 'Charging, Power Banks & Soundcore Audio',
    description: 'High-efficiency GaN fast chargers, solar power banks, and Soundcore wireless audio hardware.',
  },
  sony: {
    companyName: 'Sony Corporation',
    country: 'Japan · Official Distributor',
    categoryFocus: 'Noise-Cancelling Audio & Entertainment',
    description: 'Flagship WH-series wireless headphones, home entertainment audio, and imaging accessories.',
  },
  aerofly: {
    companyName: 'AeroFly Athletics Ltd.',
    country: 'Regional · Official Brand Store',
    categoryFocus: 'Running Footwear & Sportswear',
    description: 'Breathable performance running shoes and athletic apparel built for road and trail runners.',
  },
  'aurora-kitchen': {
    companyName: 'Aurora Home & Kitchen Appliances Ltd.',
    country: 'Regional · Authorized Partner',
    categoryFocus: 'Kitchen Appliances & Cookware',
    description: 'Heavy-duty blenders, smart air fryers, and modern countertop kitchen appliances for everyday homes.',
  },
  'botanica-ke': {
    companyName: 'Botanica East Africa Cosmetics Ltd.',
    country: 'Nairobi · Official Brand',
    categoryFocus: 'Skincare & Personal Care',
    description: 'Dermatologist-tested botanical serums, cleansers, and daily UV hydration formulas.',
  },
  'altus-carry': {
    companyName: 'Altus Leather & Travel Goods Ltd.',
    country: 'Regional · Official Maker',
    categoryFocus: 'Leather Backpacks & Work Bags',
    description: 'Hand-finished commuter leather backpacks, padded laptop sleeves, and durable travel carry.',
  },
  probook: {
    companyName: 'ProBook Computing Systems Inc.',
    country: 'Global · Authorized Reseller',
    categoryFocus: 'Ultrabooks, Monitors & Workstations',
    description: 'Business-grade aluminum ultrabooks and productivity hardware with local warranty support.',
  },
};

export function getOfficialBrandCompany(brand: Brand): OfficialBrandCompanyMeta {
  const key = brand.slug.toLowerCase();
  if (BRAND_META_BY_SLUG[key]) {
    return BRAND_META_BY_SLUG[key];
  }
  return {
    companyName: `${brand.name} Official Company`,
    country: 'Authorized Brand Partner',
    categoryFocus: 'Genuine Branded Products',
    description: `Official product line from ${brand.name}, fulfilled with verified warranty and nationwide delivery.`,
  };
}
