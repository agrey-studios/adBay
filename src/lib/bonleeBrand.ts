/**
 * Single source of truth for Bonlee Marketplace branding, contact details,
 * legal placeholders, and escrow/commission math (6% product + 6% shipping).
 *
 * IMPORTANT: Never invent a legal business name, registration number, or
 * physical address. Use the admin-editable placeholder strings below until
 * the owner fills them in from the Admin panel.
 */

export const BONLEE_BRAND = {
  name: 'Bonlee',
  legalName: 'Bonlee',
  tagline: 'Bonlee | Affordable Online Shopping in Kenya',
  shortTagline: 'Affordable Online Shopping in Kenya',
  description:
    'Shop affordable phones, electronics, fashion, home & kitchen, beauty, and computing on Bonlee Kenya. Pay securely with M-Pesa — money is held by Bonlee until your order is complete.',
  website: 'https://www.bonlee.co.ke',
  domain: 'bonlee.co.ke',
  email: 'c-care@bonlee.co.ke',
  phoneDisplay: '+254 111 296 955',
  phoneE164: '+254111296955',
  telHref: 'tel:+254111296955',
  whatsappNumber: '254111296955',
  whatsappHref: 'https://wa.me/254111296955',
  currency: 'KES',
  country: 'Kenya',
  lastUpdated: '26 December 2026',
  lastUpdatedIso: '2026-12-26',
  legalPlaceholders: {
    legalBusinessName: '[Legal Business Name]',
    registrationNumber: '[Registration Number]',
    physicalAddress: '[Physical Address]',
  },
} as const;

export const BONLEE_COMMISSION_RATES = {
  productCommissionRate: 6, // 6% of product amount
  shippingCommissionRate: 6, // 6% of delivery/shipping fee
  productCommissionDecimal: 0.06,
  shippingCommissionDecimal: 0.06,
  defaultAutoCompleteDays: 3, // Admin-configurable days after Delivered
} as const;

export interface BonleeEscrowBreakdownInput {
  productAmountKES: number;
  deliveryFeeKES: number;
  productCommissionRate?: number;
  shippingCommissionRate?: number;
}

export interface BonleeEscrowBreakdown {
  productAmountKES: number;
  deliveryFeeKES: number;
  totalPaidKES: number;
  productCommissionRate: number;
  shippingCommissionRate: number;
  productCommissionKES: number;
  shippingCommissionKES: number;
  totalCommissionKES: number;
  sellerProductPayoutKES: number;
  sellerDeliveryPayoutKES: number;
  sellerNetPayoutKES: number;
}

/**
 * Computes the exact Bonlee escrow & commission breakdown:
 * - Buyer pays Bonlee full total (productAmountKES + deliveryFeeKES)
 * - Bonlee holds both in escrow until order is Complete
 * - Commission: 6% on product + 6% on shipping/delivery (default; admin-configurable)
 * - Example: product KES 1,000 + delivery KES 200 -> buyer pays KES 1,200;
 *   commission KES 60 + KES 12 = KES 72; seller payout KES 940 + KES 188 = KES 1,128.
 */
export function computeBonleeEscrowBreakdown(
  input: BonleeEscrowBreakdownInput
): BonleeEscrowBreakdown {
  const productAmountKES = Math.max(0, Math.round(Number(input.productAmountKES) || 0));
  const deliveryFeeKES = Math.max(0, Math.round(Number(input.deliveryFeeKES) || 0));
  const productCommissionRate =
    typeof input.productCommissionRate === 'number' && Number.isFinite(input.productCommissionRate)
      ? Math.max(0, Math.min(100, input.productCommissionRate))
      : BONLEE_COMMISSION_RATES.productCommissionRate;
  const shippingCommissionRate =
    typeof input.shippingCommissionRate === 'number' && Number.isFinite(input.shippingCommissionRate)
      ? Math.max(0, Math.min(100, input.shippingCommissionRate))
      : BONLEE_COMMISSION_RATES.shippingCommissionRate;

  const productCommissionKES = Math.round(productAmountKES * (productCommissionRate / 100));
  const shippingCommissionKES = Math.round(deliveryFeeKES * (shippingCommissionRate / 100));
  const totalCommissionKES = productCommissionKES + shippingCommissionKES;
  const sellerProductPayoutKES = Math.max(0, productAmountKES - productCommissionKES);
  const sellerDeliveryPayoutKES = Math.max(0, deliveryFeeKES - shippingCommissionKES);
  const sellerNetPayoutKES = sellerProductPayoutKES + sellerDeliveryPayoutKES;
  const totalPaidKES = productAmountKES + deliveryFeeKES;

  return {
    productAmountKES,
    deliveryFeeKES,
    totalPaidKES,
    productCommissionRate,
    shippingCommissionRate,
    productCommissionKES,
    shippingCommissionKES,
    totalCommissionKES,
    sellerProductPayoutKES,
    sellerDeliveryPayoutKES,
    sellerNetPayoutKES,
  };
}

export function buildBonleeWhatsAppUrl(message?: string): string {
  if (!message || !message.trim()) {
    return BONLEE_BRAND.whatsappHref;
  }
  return `${BONLEE_BRAND.whatsappHref}?text=${encodeURIComponent(message.trim())}`;
}

export function buildBonleeProductWhatsAppUrl(productTitle: string, productUrl: string): string {
  const msg = `Hello Bonlee Support, I need help with this product:\n${productTitle}\n${productUrl}`;
  return buildBonleeWhatsAppUrl(msg);
}

export function buildBonleeOrderWhatsAppUrl(orderId: string, context?: string): string {
  const extra = context ? ` (${context})` : '';
  return buildBonleeWhatsAppUrl(
    `Hello Bonlee Support, I need help with Order #${orderId}${extra}.`
  );
}

export const BONLEE_POLICY_PATHS = [
  '/terms',
  '/privacy',
  '/returns',
  '/delivery',
  '/payment',
  '/seller-terms',
  '/seller-fees',
  '/prohibited-items',
  '/dispute-resolution',
  '/cookies',
  '/warranty',
  '/complaints',
  '/contact',
  '/about',
  '/faq',
] as const;

export type BonleePolicySlug = (typeof BONLEE_POLICY_PATHS)[number];

/**
 * Legacy URL & `/page/*` slug redirects to clean top-level Bonlee routes.
 */
export const BONLEE_LEGACY_POLICY_REDIRECTS: Record<string, string> = {
  'terms-and-conditions': '/terms',
  'privacy-policy': '/privacy',
  'return-policy': '/returns',
  'refund-policy': '/returns',
  'delivery-policy': '/delivery',
  'shipping-policy': '/delivery',
  'payment-policy': '/payment',
  'buyer-protection': '/payment',
  'escrow-policy': '/payment',
  'seller-terms-and-conditions': '/seller-terms',
  'seller-agreement': '/seller-terms',
  'seller-fees-and-commission': '/seller-fees',
  'commission-policy': '/seller-fees',
  'prohibited': '/prohibited-items',
  'disputes': '/dispute-resolution',
  'cookie-policy': '/cookies',
  'warranty-policy': '/warranty',
  'complaints-policy': '/complaints',
  'contact-us': '/contact',
  'about-us': '/about',
  'faqs': '/faq',
  'help': '/faq',
};

/**
 * Canonical Bonlee category tree. Grocery & Essentials and Automotive & Tools
 * are marked optional so they stay hidden unless real live products exist.
 */
export const BONLEE_CATEGORY_SLUGS_OPTIONAL = new Set([
  'grocery-essentials',
  'automotive-tools',
  'groceries',
  'automotive',
]);
