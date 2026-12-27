import { BONLEE_BRAND } from '../lib/bonleeBrand';
import type { CmsPage } from '../types/marketplace';

export interface BonleePolicySection {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export const BONLEE_POLICY_VERSION = '2026-12-26-v1';

export interface BonleePolicyDoc {
  slug: string; // without leading slash, e.g. 'terms'
  path: string; // with leading slash, e.g. '/terms'
  title: string;
  shortTitle: string;
  metaDescription: string;
  version: string;
  lastUpdated: string;
  summary: string;
  sections: BonleePolicySection[];
}

const CONTACT_LINE = `Email: ${BONLEE_BRAND.email} | Phone / WhatsApp: ${BONLEE_BRAND.phoneDisplay} (${BONLEE_BRAND.website})`;
const LEGAL_ENTITY = BONLEE_BRAND.name;

const CHANGES_TO_POLICIES_SECTION: BonleePolicySection = {
  id: 'changes-to-policies',
  heading: 'Changes to Terms and Policies',
  paragraphs: [
    'Bonlee may revise, update, amend, replace, or remove any part of these Terms and Policies at any time without prior warning or prior notice to users.',
    'Updated Terms and Policies take effect immediately when posted on Bonlee website, unless a later effective date is stated on the updated page.',
    'Users, buyers, and sellers should continuously read and review Bonlee Terms and Policies to ensure they understand and agree with them before using Bonlee, placing an order, listing a product, or continuing to sell on Bonlee.',
    'By continuing to access or use Bonlee, create/keep an account, place an order, list products, accept orders, or receive payouts after updated Terms and Policies are posted, you confirm that you have read, understood, and agree to the updated Terms and Policies.',
    'If you do not agree with updated Terms and Policies, you must stop using Bonlee, stop placing orders, stop listing/selling products, and contact Bonlee Support to close your account where applicable.',
  ],
  bullets: [
    'Updated Terms and Policies apply to future use, orders, listings, and seller activity after posting.',
    'Orders already placed and paid remain governed by the policy version and commission rate at the time of the order, unless Kenyan law requires otherwise or a clarification is made with no material disadvantage.',
    'Nothing removes mandatory rights under Kenyan law, including consumer protection, data protection, product safety, refunds for wrong, damaged, defective, or counterfeit goods, and the right to complain to a regulator or court.',
    'Sellers may be required to re-accept materially updated seller policies, without creating a prior-warning duty for Bonlee.',
  ],
};

const RAW_BONLEE_POLICY_DOCS: Omit<BonleePolicyDoc, 'version'>[] = [
  {
    slug: 'terms',
    path: '/terms',
    title: 'Terms & Conditions',
    shortTitle: 'Terms',
    metaDescription: 'Terms and conditions for buying and selling on Bonlee Kenya.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'These Terms govern your use of Bonlee (https://www.bonlee.co.ke), a multi-vendor online marketplace in Kenya operated by ' +
      LEGAL_ENTITY +
      '.',
    sections: [
      {
        id: 'about-marketplace',
        heading: '1. About Bonlee Marketplace',
        paragraphs: [
          'Bonlee connects independent sellers with buyers across Kenya. When you buy an item listed by an independent seller, your sales contract for the item is with that seller, unless the listing is clearly marked "Sold by Bonlee".',
          'Bonlee Official Store may sell products directly on the platform with an "Official Store" badge and follows the same marketplace rules, fees, and policies with no hidden ranking advantage.',
        ],
      },
      {
        id: 'accounts',
        heading: '2. Your Account & Security',
        paragraphs: [
          'You must provide accurate information when creating an account or placing an order. Keep your login credentials confidential.',
          'Bonlee will never ask you for your M-Pesa PIN, account password, or one-time password (OTP) over phone, SMS, WhatsApp, or email.',
        ],
      },
      {
        id: 'orders-pricing',
        heading: '3. Orders, Pricing & Payment',
        paragraphs: [
          'All prices are displayed in Kenyan Shillings (KES). At checkout, buyers pay Bonlee the full order total covering both the product subtotal and the delivery fee.',
          'Payment is held securely by Bonlee until you mark the order Complete in your Bonlee account, provided there is no open dispute. Do not pay sellers separately for delivery fees already paid on Bonlee.',
        ],
      },
      {
        id: 'delivery-completion',
        heading: '4. Delivery, Inspection & Order Completion',
        paragraphs: [
          'Sellers deliver orders using the delivery option selected at checkout. Delivery fees are calculated by Bonlee based on your delivery zone, address, or pickup option.',
          'There is no auto-complete order and no auto-complete period on Bonlee. Delivered status alone does not complete an order. An order becomes Complete only when you mark it Complete in your Bonlee account, or when Bonlee Support manually resolves and completes it after a dispute or investigation according to policy.',
        ],
      },
      {
        id: 'prohibited-conduct',
        heading: '5. Prohibited Conduct',
        paragraphs: [
          'Users must not list prohibited or counterfeit items, manipulate reviews or pricing, bypass Bonlee checkout to avoid fees, or harass other users.',
        ],
      },
      {
        id: 'governing-law',
        heading: '6. Governing Law & Contact',
        paragraphs: [
          'These Terms are governed by the laws of the Republic of Kenya, including the Consumer Protection Act, 2012 and the Data Protection Act, 2019.',
          `Questions about these Terms can be sent to ${CONTACT_LINE}.`,
        ],
      },
    ],
  },
  {
    slug: 'privacy',
    path: '/privacy',
    title: 'Privacy Policy',
    shortTitle: 'Privacy',
    metaDescription: 'How Bonlee collects, protects, and uses personal data in compliance with Kenya Data Protection Act, 2019.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'Bonlee respects your privacy and handles personal information in line with the Kenya Data Protection Act, 2019. Data controller: ' +
      LEGAL_ENTITY +
      '.',
    sections: [
      {
        id: 'data-collected',
        heading: '1. Information We Collect',
        paragraphs: [
          'We collect the information necessary to run your account, process orders, coordinate delivery, hold payments safely, prevent fraud, and support you:',
        ],
        bullets: [
          'Account details: name, email address, phone number.',
          'Order and delivery details: delivery town, area, landmark, and recipient contact (shared only with the fulfilling seller after order confirmation).',
          'Payment records: M-Pesa confirmation codes and transaction amounts (we never see or store your M-Pesa PIN).',
          'Seller verification records: shop details and payout information submitted during onboarding.',
        ],
      },
      {
        id: 'how-used',
        heading: '2. How We Use Information',
        paragraphs: [
          'We use your information to fulfil orders, hold and release payments, send order updates via in-app notifications, email, SMS, or WhatsApp, resolve disputes, comply with tax/legal duties, and improve Bonlee.',
          'We do not sell your personal information to third parties.',
        ],
      },
      {
        id: 'seller-privacy',
        heading: '3. Public Seller Profiles',
        paragraphs: [
          'Seller phone numbers, email addresses, and exact physical addresses are not publicly displayed on product pages. Buyers contact Bonlee Customer Care for pre-purchase questions.',
        ],
      },
      {
        id: 'your-rights',
        heading: '4. Your Data Rights',
        paragraphs: [
          'Under the Kenya Data Protection Act, 2019, you may request access to, correction of, or deletion of your personal data (subject to legal record-keeping obligations).',
          `Submit privacy requests to ${CONTACT_LINE}.`,
        ],
      },
    ],
  },
  {
    slug: 'delivery',
    path: '/delivery',
    title: 'Delivery Policy',
    shortTitle: 'Delivery',
    metaDescription: 'How seller delivery, pickup stations, fees, and timelines work on Bonlee Kenya.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'Delivery on Bonlee is fulfilled by the seller, while the delivery fee is paid upfront through Bonlee and held securely until your order is complete.',
    sections: [
      {
        id: 'how-it-works',
        heading: '1. Centralised Checkout Delivery Fee',
        paragraphs: [
          'When you place an order on Bonlee, you pay the product subtotal plus the delivery fee directly to Bonlee at checkout.',
          'No extra delivery payment should be made directly to the seller or rider unless you formally agree to an updated address outside the original delivery area through Bonlee Support.',
        ],
      },
      {
        id: 'delivery-options',
        heading: '2. Delivery Options & Estimates',
        paragraphs: [
          'Available delivery options, such as home/office delivery or pickup station, and estimated delivery times are shown at checkout and on each product page where available.',
          'Bonlee sets delivery zones, delivery addresses/areas, and delivery prices depending on zone. Sellers do not set delivery fees or delivery zone prices.',
          'Multi-seller carts are grouped by seller. Each seller delivers their own items separately, with the delivery fee for each seller group clearly itemised before payment, calculated by Bonlee delivery zone for your address or pickup option.',
        ],
      },
      {
        id: 'after-delivery',
        heading: '3. Receiving & Inspecting Your Order',
        paragraphs: [
          'Inspect your package on arrival for obvious damage, missing items, or wrong models. Keep your delivery confirmation and packaging until you confirm everything works as described.',
          'Delivered status alone does not complete your order. If everything is in good condition, mark your order Complete in your Bonlee account. If there is any problem, do not mark the order Complete — open a dispute and your payment remains held during the dispute.',
        ],
      },
      {
        id: 'delivery-support',
        heading: '4. Delivery Help',
        paragraphs: [
          `For delayed, missing, or damaged deliveries, contact Bonlee Support: ${CONTACT_LINE}.`,
        ],
      },
    ],
  },
  {
    slug: 'payment',
    path: '/payment',
    title: 'Payment & Buyer Protection Policy',
    shortTitle: 'Payment & Protection',
    metaDescription: 'How M-Pesa escrow payments, held funds, and buyer protection work on Bonlee Kenya.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'Every Bonlee checkout order is protected by escrow-style held payment: buyers pay Bonlee in full, and funds are released to the seller only after the order is Complete.',
    sections: [
      {
        id: 'held-payment',
        heading: '1. How Bonlee Holds Your Payment',
        paragraphs: [
          'When you pay at checkout, including via M-Pesa, Bonlee receives and holds the full total covering both the product subtotal and the delivery fee.',
          'Money is NOT immediately sent to the seller. It stays protected by Bonlee until you mark the order Complete, provided there is no open dispute.',
          'Cash on Delivery is not available for now.',
        ],
      },
      {
        id: 'no-cod-escrow',
        heading: '2. Cash on Delivery (COD)',
        paragraphs: [
          'Cash on Delivery is not available for now.',
        ],
      },
      {
        id: 'dispute-hold',
        heading: '3. Disputes Pause Payout',
        paragraphs: [
          'If you open a dispute before the order is marked Complete, Bonlee freezes the held funds until both sides are heard and our team reaches a fair resolution (full refund, partial refund, replacement, or release to seller).',
        ],
      },
      {
        id: 'security-warning',
        heading: '4. Payment Safety Warning',
        paragraphs: [
          'Never pay a seller directly outside Bonlee checkout. Off-platform payments are NOT covered by Bonlee Buyer Protection.',
          'Bonlee will NEVER ask for your M-Pesa PIN, password, or OTP.',
          `Payment support: ${CONTACT_LINE}.`,
        ],
      },
    ],
  },
  {
    slug: 'returns',
    path: '/returns',
    title: 'Returns & Refunds Policy',
    shortTitle: 'Returns & Refunds',
    metaDescription: 'Eligibility, timelines, and refund process for returns on Bonlee Kenya.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'If an item arrives damaged, defective, wrong, or materially different from its listing, you may request a return or refund before the order is marked Complete.',
    sections: [
      {
        id: 'eligible-reasons',
        heading: '1. Eligible Return Reasons',
        paragraphs: ['Returns or refunds may be requested when:'],
        bullets: [
          'The item arrived damaged or broken.',
          'The wrong item, colour, size, or variant was delivered.',
          'The item is defective or does not work as described.',
          'Parts or accessories shown in the listing are missing.',
          'The item is counterfeit or not genuine as advertised.',
        ],
      },
      {
        id: 'how-to-return',
        heading: '2. How to Request a Return',
        paragraphs: [
          'Open a dispute from your Bonlee Orders page before marking the order Complete.',
          'Attach clear photos or a short video showing the item, packaging, and issue. Bonlee pauses seller payout while reviewing the claim.',
        ],
      },
      {
        id: 'refund-timing',
        heading: '3. Refund Process',
        paragraphs: [
          'Approved refunds are returned to the buyer via the original payment method (e.g., M-Pesa) after return verification where required.',
          'Non-returnable hygiene items, perishables, and custom-made products are excluded unless they arrive damaged, wrong, or defective.',
        ],
      },
      {
        id: 'returns-contact',
        heading: '4. Need Help With a Return?',
        paragraphs: [`Contact Bonlee Customer Care: ${CONTACT_LINE}.`],
      },
    ],
  },
  {
    slug: 'seller-terms',
    path: '/seller-terms',
    title: 'Seller Terms & Conditions',
    shortTitle: 'Seller Terms',
    metaDescription: 'Rules, fulfilment standards, payout terms, and responsibilities for Bonlee Kenya sellers.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'By listing products on Bonlee, sellers agree to supply genuine goods, fulfil orders promptly, honour listed pricing, and receive payouts through Bonlee escrow.',
    sections: [
      {
        id: 'seller-eligibility',
        heading: '1. Seller Onboarding & Accurate Listings',
        paragraphs: [
          'All seller applications are reviewed by Bonlee before shops go live. Listings must show real product photos, accurate specs, stock counts, prices in KES, and truthful warranty information.',
        ],
      },
      {
        id: 'fulfilment',
        heading: '2. Order Fulfilment & Delivery',
        paragraphs: [
          'Sellers must accept orders promptly, dispatch within their stated timeframe, and deliver using the delivery option the buyer selected and paid for through Bonlee.',
          'Sellers may NOT ask buyers for extra delivery fees outside Bonlee checkout or steer buyers to complete transactions off-platform.',
        ],
      },
      {
        id: 'payout-release',
        heading: '3. Escrow Payouts & Commissions',
        paragraphs: [
          'Bonlee holds both the product subtotal and delivery fee until the buyer marks the order Complete in their Bonlee account, or Bonlee Support manually resolves and completes the order after a dispute or investigation according to policy. Delivered status alone does not release payout.',
          'Upon completion, Bonlee deducts the applicable product commission (default 6%) and shipping/delivery commission (default 6%), then releases the net payout to the seller. See Seller Fees for full examples.',
        ],
      },
      {
        id: 'enforcement',
        heading: '4. Account Enforcement',
        paragraphs: [
          'Repeated late dispatch, counterfeit goods, prohibited listings, or off-platform solicitation may result in listing removal, held payouts during investigation, or shop suspension.',
          `Seller Support: ${CONTACT_LINE}.`,
        ],
      },
    ],
  },
  {
    slug: 'seller-fees',
    path: '/seller-fees',
    title: 'Seller Fees & Commission',
    shortTitle: 'Seller Fees',
    metaDescription: 'Transparent Bonlee marketplace commission rates: 6% product commission and 6% shipping commission.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'Bonlee keeps marketplace fees simple and transparent. There are no hidden checkout charges — commission is only deducted when an order completes.',
    sections: [
      {
        id: 'commission-rates',
        heading: '1. Standard Commission Rates',
        paragraphs: [
          'Default Bonlee commission rates applied to future orders are:',
        ],
        bullets: [
          'Product commission: 6% of the product amount.',
          'Shipping / delivery commission: 6% of the delivery fee.',
          'Admin may update default rates for future orders only; existing placed orders keep the rate locked at checkout.',
        ],
      },
      {
        id: 'example-breakdown',
        heading: '2. Worked Payout Example',
        paragraphs: [
          'Suppose a buyer purchases a product priced at KES 1,000 with a KES 200 delivery fee:',
        ],
        bullets: [
          'Buyer pays Bonlee: KES 1,200 (KES 1,000 product + KES 200 delivery).',
          'Product commission (6% of KES 1,000): KES 60.',
          'Delivery commission (6% of KES 200): KES 12.',
          'Total Bonlee commission: KES 72.',
          'Seller product payout: KES 940.',
          'Seller delivery payout: KES 188.',
          'Total seller net payout: KES 1,128.',
        ],
      },
      {
        id: 'statements',
        heading: '3. Payout Statements & Transparency',
        paragraphs: [
          'Every seller order displays the full breakdown (buyer paid, product commission, delivery commission, and net payout) before you accept the order and inside your Seller Payout Statement.',
          `Fee enquiries: ${CONTACT_LINE}.`,
        ],
      },
    ],
  },
  {
    slug: 'prohibited-items',
    path: '/prohibited-items',
    title: 'Prohibited Items Policy',
    shortTitle: 'Prohibited Items',
    metaDescription: 'Items that cannot be listed or sold on Bonlee Kenya.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'To keep Bonlee safe and lawful in Kenya, the following items are strictly prohibited from listing or sale.',
    sections: [
      {
        id: 'banned-categories',
        heading: '1. Strictly Prohibited Items',
        paragraphs: ['Sellers may not list:'],
        bullets: [
          'Counterfeit, replica, or stolen goods.',
          'Illegal drugs, controlled substances, and drug paraphernalia.',
          'Weapons, firearms, ammunition, and explosives.',
          'Hazardous, flammable, or toxic chemicals without lawful approval.',
          'Adult/explicit content, illicit digital downloads, or pirated media.',
          'Regulated medicines requiring a licensed pharmacy prescription.',
          'Wildlife products, ivory, or protected species items.',
          'Financial instruments, forged documents, or personal data lists.',
        ],
      },
      {
        id: 'reporting',
        heading: '2. Reporting a Listing',
        paragraphs: [
          `If you spot a prohibited or suspicious listing, report it immediately to ${CONTACT_LINE}.`,
        ],
      },
    ],
  },
  {
    slug: 'dispute-resolution',
    path: '/dispute-resolution',
    title: 'Dispute Resolution Policy',
    shortTitle: 'Disputes',
    metaDescription: 'How Bonlee investigates and resolves buyer-seller order disputes fairly.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'When an order issue cannot be resolved directly, Bonlee holds the escrowed funds and mediates a fair decision based on evidence from both buyer and seller.',
    sections: [
      {
        id: 'opening-dispute',
        heading: '1. Opening a Dispute',
        paragraphs: [
          'Buyers must open a dispute from their order page before marking the order Complete.',
          'As soon as a dispute is opened, seller payout is frozen until resolution.',
        ],
      },
      {
        id: 'evidence-review',
        heading: '2. Evidence & Review',
        paragraphs: [
          'Both buyer and seller may submit photos, videos, delivery confirmation, serial numbers, and order messages. Our team reviews evidence fairly against the original listing and delivery records.',
        ],
      },
      {
        id: 'outcomes',
        heading: '3. Possible Outcomes',
        paragraphs: ['Depending on findings, Bonlee may decide on:'],
        bullets: [
          'Full refund to buyer (with item return where applicable).',
          'Partial refund to buyer and remaining balance to seller.',
          'Replacement item shipped by seller.',
          'Release of full net payout to seller if item matches the listing.',
        ],
      },
      {
        id: 'escalation',
        heading: '4. Dispute Escalation',
        paragraphs: [`To follow up on an active dispute, contact ${CONTACT_LINE}.`],
      },
    ],
  },
  {
    slug: 'cookies',
    path: '/cookies',
    title: 'Cookie Policy',
    shortTitle: 'Cookies',
    metaDescription: 'How Bonlee uses essential, analytics, and preference cookies.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'Bonlee uses browser cookies and local storage to keep your cart, login session, and preferences working properly.',
    sections: [
      {
        id: 'types',
        heading: '1. Types of Cookies We Use',
        paragraphs: ['We group cookies into three categories:'],
        bullets: [
          'Essential: Required for login, cart, checkout, security, and saving your cookie choice.',
          'Analytics: Optional usage metrics that help us improve search speed and site reliability.',
          'Marketing: Optional promotional relevance settings.',
        ],
      },
      {
        id: 'manage-cookies',
        heading: '2. Managing Your Preferences',
        paragraphs: [
          'You can Accept All, Reject Non-Essential, or customise settings via our cookie banner, or clear cookies anytime in your browser settings.',
          `Cookie questions: ${CONTACT_LINE}.`,
        ],
      },
    ],
  },
  {
    slug: 'warranty',
    path: '/warranty',
    title: 'Warranty Policy',
    shortTitle: 'Warranty',
    metaDescription: 'How manufacturer and seller warranties apply on Bonlee Kenya.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'Where a product includes a warranty, its duration and type (manufacturer or seller warranty) are displayed on the product page.',
    sections: [
      {
        id: 'warranty-coverage',
        heading: '1. Coverage',
        paragraphs: [
          'Warranties cover manufacturing defects under normal use. If a product listing does not specify a warranty, the Warranty section is hidden and standard statutory consumer protections still apply.',
        ],
      },
      {
        id: 'exclusions',
        heading: '2. What Is Not Covered',
        paragraphs: [
          'Warranties generally exclude accidental physical damage, liquid spills, unauthorised repairs, power surges, and normal wear and tear unless stated otherwise.',
        ],
      },
      {
        id: 'claiming',
        heading: '3. Making a Warranty Claim',
        paragraphs: [
          `Keep your Bonlee order receipt and serial number. Contact ${CONTACT_LINE} for assistance reaching the seller or authorised service centre.`,
        ],
      },
    ],
  },
  {
    slug: 'complaints',
    path: '/complaints',
    title: 'Complaints Policy',
    shortTitle: 'Complaints',
    metaDescription: 'How to submit a formal complaint to Bonlee Customer Care.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'We take every buyer and seller complaint seriously and aim to respond promptly and transparently.',
    sections: [
      {
        id: 'how-to-complain',
        heading: '1. How to File a Complaint',
        paragraphs: [
          'Please include your full name, order number (if applicable), summary of the issue, and any supporting photos or receipts.',
          `Send complaints to ${CONTACT_LINE}.`,
        ],
      },
      {
        id: 'timelines',
        heading: '2. Acknowledgement & Resolution',
        paragraphs: [
          'We acknowledge complaints within 1 business day and aim to provide a clear resolution or status update within 3 to 5 business days depending on investigation complexity.',
        ],
      },
    ],
  },
  {
    slug: 'contact',
    path: '/contact',
    title: 'Contact Bonlee',
    shortTitle: 'Contact Us',
    metaDescription: 'Reach Bonlee Kenya Customer Care via email c-care@bonlee.co.ke or phone/WhatsApp +254 111 296 955.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'Our Customer Care team is ready to help with orders, delivery updates, returns, disputes, and seller onboarding.',
    sections: [
      {
        id: 'direct-channels',
        heading: '1. Customer Care Channels',
        paragraphs: ['Reach us directly through any official Bonlee channel:'],
        bullets: [
          `Email: ${BONLEE_BRAND.email}`,
          `Phone: ${BONLEE_BRAND.phoneDisplay}`,
          `WhatsApp: ${BONLEE_BRAND.whatsappHref}`,
          `Website: ${BONLEE_BRAND.website}`,
        ],
      },
      {
        id: 'business-details',
        heading: '2. Legal & Business Details',
        paragraphs: [
          `Registered operator: ${LEGAL_ENTITY}.`,
          'Bonlee will never ask you for your M-Pesa PIN, account password, or OTP.',
        ],
      },
    ],
  },
  {
    slug: 'about',
    path: '/about',
    title: 'About Bonlee Marketplace',
    shortTitle: 'About Us',
    metaDescription: 'Learn about Bonlee — affordable online shopping across Kenya connecting independent sellers with buyers.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'Bonlee connects independent sellers with buyers across Kenya. When you buy an item listed by an independent seller, your sales contract for the item is with that seller, unless the listing is clearly marked Sold by Bonlee.',
    sections: [
      {
        id: 'about-bonlee-marketplace',
        heading: '1. About Bonlee Marketplace',
        paragraphs: [
          'Bonlee connects independent sellers with buyers across Kenya. When you buy an item listed by an independent seller, your sales contract for the item is with that seller, unless the listing is clearly marked Sold by Bonlee.',
          'Bonlee Official Store may sell products directly on the platform with an Official Store badge and follows the same marketplace rules, fees, and policies with no hidden ranking advantage.',
        ],
      },
      {
        id: 'contact',
        heading: '2. Connect With Us',
        paragraphs: [`Have a question or partnership enquiry? Contact ${CONTACT_LINE}.`],
      },
    ],
  },
  {
    slug: 'faq',
    path: '/faq',
    title: 'Frequently Asked Questions',
    shortTitle: 'FAQ',
    metaDescription: 'Answers to common questions about buying, delivery, M-Pesa held payments, returns, and disputes on Bonlee Kenya.',
    lastUpdated: BONLEE_BRAND.lastUpdated,
    summary:
      'Quick answers about shopping safely, paying with M-Pesa, delivery fees, returns, and disputes on Bonlee.',
    sections: [
      {
        id: 'buyer-faq',
        heading: '1. Buying & Paying on Bonlee',
        paragraphs: [
          'How does Buyer Protection work? When you pay at checkout, including via M-Pesa, Bonlee receives and holds the full total covering both the product subtotal and the delivery fee. Money is NOT immediately sent to the seller and stays protected until you mark the order Complete, provided there is no open dispute.',
          'Do I pay delivery again when the rider arrives? No. Delivery is already paid through Bonlee at checkout.',
          'Can I pay with Cash on Delivery? Cash on Delivery is not available for now.',
          'Is there an auto-complete order timer? No. There is no auto-complete order and no auto-complete period on Bonlee. Delivered status alone does not complete an order — you mark the order Complete in your Bonlee account when you are satisfied.',
        ],
      },
      {
        id: 'support-faq',
        heading: '2. Still Need Help?',
        paragraphs: [`Reach Bonlee Customer Care anytime at ${CONTACT_LINE}.`],
      },
    ],
  },
];

export const BONLEE_POLICY_DOCS: BonleePolicyDoc[] = RAW_BONLEE_POLICY_DOCS.map((doc) => ({
  ...doc,
  version: BONLEE_POLICY_VERSION,
  sections: doc.sections.some((s) => s.id === CHANGES_TO_POLICIES_SECTION.id)
    ? doc.sections
    : [...doc.sections, CHANGES_TO_POLICIES_SECTION],
}));

export const BONLEE_POLICY_MAP: Record<string, BonleePolicyDoc> = Object.fromEntries(
  BONLEE_POLICY_DOCS.map((doc) => [doc.slug, doc])
);

export function getBonleePolicyBySlug(slug?: string): BonleePolicyDoc | undefined {
  if (!slug) return undefined;
  const clean = slug.replace(/^\/+|\/+$/g, '').toLowerCase();
  return BONLEE_POLICY_MAP[clean];
}

export function renderPolicyDocToText(doc: BonleePolicyDoc): string {
  const parts: string[] = [
    doc.summary,
    `Last updated: ${doc.lastUpdated}`,
    `Version: ${doc.version}`,
  ];
  for (const section of doc.sections) {
    parts.push(`\n${section.heading}`);
    for (const p of section.paragraphs) {
      parts.push(p);
    }
    if (section.bullets?.length) {
      for (const b of section.bullets) {
        parts.push(`• ${b}`);
      }
    }
  }
  return parts.join('\n');
}

export const BONLEE_SEED_CMS_PAGES: CmsPage[] = BONLEE_POLICY_DOCS.map((doc) => ({
  id: doc.slug,
  slug: doc.slug,
  title: doc.title,
  metaTitle: `${doc.title} | ${BONLEE_BRAND.name}`,
  metaDescription: doc.metaDescription,
  content: renderPolicyDocToText(doc),
  version: doc.version,
  lastUpdatedDate: doc.lastUpdated,
  published: true,
  updatedAt: BONLEE_BRAND.lastUpdatedIso,
}));
