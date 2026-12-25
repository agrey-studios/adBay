import { doc, getDocs, collection, limit, query, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { DEFAULT_ROLE_DEFINITIONS } from '../lib/rbac';
import { Brand, Category, CmsPage, Coupon, FaqItem, MarketplaceSettings, Product, Promotion, SiteContentConfig, Store } from '../types/marketplace';

export const IMG_HERO_BANNER = '/src/assets/images/hero_adbay_banner_1795696388810.jpg';
export const IMG_SMARTPHONE = '/src/assets/images/prod_smartphone_pro_1795696389267.jpg';
export const IMG_LAPTOP = '/src/assets/images/prod_ultrabook_laptop_1795696390235.jpg';
export const IMG_HEADPHONES = '/src/assets/images/prod_wireless_headphones_1795696390214.jpg';
export const IMG_SMART_TV = '/src/assets/images/prod_smart_tv_1795696390954.jpg';
export const IMG_SNEAKERS = '/src/assets/images/prod_running_sneakers_1795696391648.jpg';
export const IMG_KITCHEN = '/src/assets/images/prod_kitchen_blender_1795696392214.jpg';
export const IMG_SKINCARE = '/src/assets/images/prod_skincare_serum_1795696393021.jpg';
export const IMG_BACKPACK = '/src/assets/images/prod_leather_backpack_1795696392674.jpg';
export const IMG_POWERBANK = '/src/assets/images/prod_powerbank_solar_1795696393393.jpg';

export const DEFAULT_SITE_CONTENT: SiteContentConfig = {
  id: 'global',
  announcementEnabled: true,
  announcementText: 'Fast nationwide delivery on all orders · Pay seamlessly via M-Pesa STK Push & Card',
  announcementLink: '/deals',
  homepageHeadline: 'Buy & Sell Online with Trusted Sellers',
  homepageSubheadline: 'Discover verified sellers, fast nationwide courier delivery, and secure M-Pesa checkout.',
  contactEmail: 'contact@adbay.co.ke',
  contactPhone: '',
  whatsappNumber: '',
  socialFacebook: 'https://facebook.com/adbaykenya',
  socialInstagram: 'https://instagram.com/adbaykenya',
  socialTwitter: 'https://x.com/adbaykenya',
  socialTiktok: 'https://tiktok.com/@adbaykenya',
  socialYoutube: 'https://youtube.com/@adbaykenya',
  seoDefaultTitle: 'adBay — Buy & Sell Online | Online Shopping Marketplace',
  seoDefaultDescription: 'Shop electronics, phones, fashion, home appliances, beauty, and groceries from verified sellers on adBay with M-Pesa STK Push and nationwide delivery.',
  seoKeywords: 'adBay, online shopping, M-Pesa marketplace, electronics, multivendor ecommerce',
};

export const DEMO_CMS_PAGES: CmsPage[] = [
  {
    id: 'about-us',
    slug: 'about-us',
    title: 'About adBay',
    published: true,
    metaTitle: 'About adBay | Buy & Sell Online',
    metaDescription: 'Learn how adBay connects shoppers with verified retail sellers and trusted nationwide couriers.',
    content: 'adBay (www.adbay.co.ke) is an online marketplace connecting independent merchants across Nairobi, Mombasa, Kisumu, Nakuru, and Eldoret directly with everyday shoppers. Every seller is verified before listing on adBay, and every order is backed by buyer protection and tracked nationwide delivery.',
  },
  {
    id: 'contact-us',
    slug: 'contact-us',
    title: 'Contact & Help Center',
    published: true,
    metaTitle: 'Contact adBay Support | contact@adbay.co.ke',
    metaDescription: 'Reach adBay buyer protection, seller onboarding, and courier support.',
    content: 'Need help with an order, M-Pesa payment, return, or partner account? Reach our support team via WhatsApp, email, or the contact form below. Signed-in customers can also open a live support ticket for fast order tracking assistance.',
  },
  {
    id: 'privacy-policy',
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    published: true,
    metaTitle: 'Privacy Policy | adBay',
    metaDescription: 'How adBay protects customer, seller, and courier personal information under strict data protection standards.',
    content: 'adBay protects your personal contact details, delivery addresses, M-Pesa phone numbers, and order records using strict role-based access controls. Payment credentials are never stored in plain text, and customer contact info is shared only with the fulfilling seller and assigned courier for delivery. We use anonymised purchase patterns to recommend products like Users Also Bought. You can turn off personalised recommendations in Settings.',
  },
  {
    id: 'terms-and-conditions',
    slug: 'terms-and-conditions',
    title: 'Terms & Conditions',
    published: true,
    metaTitle: 'Terms & Conditions | adBay',
    metaDescription: 'Marketplace terms for buyers, independent sellers, and courier partners on adBay.',
    content: 'All purchases on adBay are retail transactions priced in Shillings (KES). Sellers participate under the applicable marketplace seller terms and fee schedule provided during seller onboarding and inside the Seller Portal, with payouts processed for eligible delivered orders.',
  },
  {
    id: 'return-policy',
    slug: 'return-policy',
    title: 'Return & Refund Policy',
    published: true,
    metaTitle: 'Return & Refund Policy | adBay',
    metaDescription: 'How adBay handles order cancellations, partial refunds, and full returns.',
    content: 'Orders in Pending state may be cancelled directly by the buyer with automatic stock restoration. After dispatch or delivery, buyers can submit full or partial refund requests within 7 days via their Order History for damaged, defective, or incorrect items.',
  },
  {
    id: 'faqs',
    slug: 'faqs',
    title: 'Frequently Asked Questions',
    published: true,
    metaTitle: 'FAQs | adBay',
    metaDescription: 'Answers to common questions about M-Pesa payments, multi-seller carts, delivery, and becoming an adBay partner.',
    content: 'Find quick answers about shopping, M-Pesa payments, pickup station collection, returns, and becoming a verified partner on adBay.',
  },
];

export const DEFAULT_FAQS: FaqItem[] = [
  {
    id: 'faq-multi-seller-checkout',
    category: 'Orders & Delivery',
    question: 'How does multi-seller checkout work on adBay?',
    answer: 'You can add products from multiple verified sellers into one shared cart and complete payment once. We split fulfillment cleanly per seller so you can track every parcel individually from your account.',
    sortOrder: 1,
    active: true,
  },
  {
    id: 'faq-delivery-options',
    category: 'Orders & Delivery',
    question: 'What delivery options can I choose during checkout?',
    answer: 'You can switch between Home Delivery, Office Delivery, or Pickup Station collection. For Pickup Stations, simply pick your County, Town, and nearest approved collection station.',
    sortOrder: 2,
    active: true,
  },
  {
    id: 'faq-pickup-station-fee',
    category: 'Orders & Delivery',
    question: 'Do I pay anything when collecting my parcel at a Pickup Station?',
    answer: 'No. Your item price and shipping are prepaid online during checkout, so the buyer collection fee at the pickup station is KES 0. Just present your pickup OTP code at the counter.',
    sortOrder: 3,
    active: true,
  },
  {
    id: 'faq-payment-methods',
    category: 'Payments',
    question: 'Which payment methods does adBay accept?',
    answer: 'We accept M-Pesa STK Push, M-Pesa Paybill, and major debit/credit cards. All transactions are priced in Kenyan Shillings (KES) and backed by buyer protection.',
    sortOrder: 4,
    active: true,
  },
  {
    id: 'faq-unverified-email-buy',
    category: 'Account',
    question: 'Do I need to verify my email before placing an order?',
    answer: 'No. Buyers can browse, add to cart, manage their profile, and complete checkout immediately after signing in. We still recommend verifying your email for added account security.',
    sortOrder: 5,
    active: true,
  },
  {
    id: 'faq-cancel-return',
    category: 'Returns & Refunds',
    question: 'How do I cancel an order or request a refund?',
    answer: 'Orders in Pending status can be cancelled directly from your Order History. After delivery, you have 7 days to request a refund for damaged, defective, or incorrect items via your account or a live support ticket.',
    sortOrder: 6,
    active: true,
  },
  {
    id: 'faq-become-partner',
    category: 'Partners & Selling',
    question: 'How do I sell on adBay or apply as a Courier, Logistics Partner, or Pick Up Store?',
    answer: 'Click "Sell on adBay" in the menu to submit your application in a few quick steps. Our team reviews every application and activates approved accounts directly.',
    sortOrder: 7,
    active: true,
  },
  {
    id: 'faq-pickup-store-requirements',
    category: 'Partners & Selling',
    question: 'What is required to register as a Pick Up Store?',
    answer: 'Pick Up Stores must operate a secure, lockable, staffed physical shop or collection counter where parcels can be safely stored and handed over to buyers using OTP verification.',
    sortOrder: 8,
    active: true,
  },
  {
    id: 'faq-track-order',
    category: 'Orders & Delivery',
    question: 'How can I track my order after paying?',
    answer: 'Open My Account and select Orders or Tracking to view live shipment milestones, courier handovers, and your pickup or delivery verification code.',
    sortOrder: 9,
    active: true,
  },
  {
    id: 'faq-contact-support',
    category: 'Account',
    question: 'How quickly does adBay Support respond?',
    answer: 'You can reach us on WhatsApp, email, or via the Contact Form on the Contact Us page. Signed-in shoppers can also open a live support ticket for direct order follow-up.',
    sortOrder: 10,
    active: true,
  },
];

export const INITIAL_SETTINGS: MarketplaceSettings = {
  defaultCommissionRate: 7,
  defaultCommissionDecimal: 0.07,
  standardDeliveryFeeKES: 250,
  expressDeliveryFeeKES: 550,
  pickupBaseFeeKES: 120,
  freeDeliveryThresholdKES: 0,
  settlementSchedule: 'weekly',
  settlementDay: 'Monday',
  supportEmail: 'contact@adbay.co.ke',
};

export const DEMO_CATEGORIES: Category[] = [
  {
    id: 'phones-tablets',
    name: 'Phones & Tablets',
    slug: 'phones-tablets',
    iconName: 'Smartphone',
    subcategories: ['5G Smartphones', 'Android Tablets', 'Phone Cases & Chargers', 'Power Banks'],
    commissionRate: 7,
    sortOrder: 1,
    active: true,
  },
  {
    id: 'computers-accessories',
    name: 'Computers & Accessories',
    slug: 'computers-accessories',
    iconName: 'Laptop',
    subcategories: ['Ultrabooks & Laptops', 'Monitors', 'Keyboards & Mice', 'Laptop Bags'],
    commissionRate: 7,
    sortOrder: 2,
    active: true,
  },
  {
    id: 'electronics',
    name: 'Electronics',
    slug: 'electronics',
    iconName: 'Tv',
    subcategories: ['4K Smart TVs', 'Headphones & Audio', 'Home Theatre', 'Cameras'],
    commissionRate: 7,
    sortOrder: 3,
    active: true,
  },
  {
    id: 'fashion-clothing',
    name: 'Fashion & Clothing',
    slug: 'fashion-clothing',
    iconName: 'Shirt',
    subcategories: ['Men Casual', 'Women Dresses', 'Activewear', 'Outerwear'],
    commissionRate: 7,
    sortOrder: 4,
    active: true,
  },
  {
    id: 'shoes-bags',
    name: 'Shoes & Bags',
    slug: 'shoes-bags',
    iconName: 'ShoppingBag',
    subcategories: ['Running Sneakers', 'Leather Backpacks', 'Travel Duffels', 'Formal Footwear'],
    commissionRate: 7,
    sortOrder: 5,
    active: true,
  },
  {
    id: 'home-living',
    name: 'Home & Living',
    slug: 'home-living',
    iconName: 'Sofa',
    subcategories: ['Living Room', 'Bedding', 'Lighting', 'Storage & Decor'],
    commissionRate: 7,
    sortOrder: 6,
    active: true,
  },
  {
    id: 'kitchen-dining',
    name: 'Kitchen & Dining',
    slug: 'kitchen-dining',
    iconName: 'Utensils',
    subcategories: ['Blenders & Mixers', 'Coffee Kettles', 'Cookware Sets', 'Air Fryers'],
    commissionRate: 7,
    sortOrder: 7,
    active: true,
  },
  {
    id: 'beauty-personal-care',
    name: 'Beauty & Personal Care',
    slug: 'beauty-personal-care',
    iconName: 'Sparkles',
    subcategories: ['Facial Serums', 'Moisturizers', 'Hair Care', 'Fragrances'],
    commissionRate: 7,
    sortOrder: 8,
    active: true,
  },
  {
    id: 'health-fitness',
    name: 'Health & Fitness',
    slug: 'health-fitness',
    iconName: 'HeartPulse',
    subcategories: ['Smart Watches', 'Gym Weights', 'Yoga Mats', 'Supplements'],
    commissionRate: 7,
    sortOrder: 9,
    active: true,
  },
  {
    id: 'baby-kids-toys',
    name: 'Baby, Kids & Toys',
    slug: 'baby-kids-toys',
    iconName: 'Baby',
    subcategories: ['Strollers', 'Educational Toys', 'Kids Clothing', 'Baby Feeding'],
    commissionRate: 7,
    sortOrder: 10,
    active: true,
  },
  {
    id: 'sports-outdoors',
    name: 'Sports & Outdoors',
    slug: 'sports-outdoors',
    iconName: 'Dumbbell',
    subcategories: ['Camping Gear', 'Cycling', 'Football & Athletics', 'Hydration'],
    commissionRate: 7,
    sortOrder: 11,
    active: true,
  },
  {
    id: 'automotive',
    name: 'Automotive',
    slug: 'automotive',
    iconName: 'Car',
    subcategories: ['Dash Cams', 'Car Care', 'Tyre Inflators', 'Interior Accessories'],
    commissionRate: 7,
    sortOrder: 12,
    active: true,
  },
  {
    id: 'office-stationery',
    name: 'Office & Stationery',
    slug: 'office-stationery',
    iconName: 'Briefcase',
    subcategories: ['Ergonomic Chairs', 'Printers & Ink', 'Notebooks', 'Desk Organizers'],
    commissionRate: 7,
    sortOrder: 13,
    active: true,
  },
  {
    id: 'grocery-household',
    name: 'Grocery & Household',
    slug: 'grocery-household',
    iconName: 'ShoppingBasket',
    subcategories: ['AA Coffee & Tea', 'Pantry Staples', 'Cleaning Supplies', 'Beverages'],
    commissionRate: 7,
    sortOrder: 14,
    active: true,
  },
];

export const DEMO_BRANDS: Brand[] = [
  { id: 'brand-samsung', name: 'Samsung', slug: 'samsung', featured: true, active: true },
  { id: 'brand-anker', name: 'Anker', slug: 'anker', featured: true, active: true },
  { id: 'brand-sony', name: 'Sony', slug: 'sony', featured: true, active: true },
  { id: 'brand-aerofly', name: 'AeroFly', slug: 'aerofly', featured: true, active: true },
  { id: 'brand-aurora', name: 'Aurora Kitchen', slug: 'aurora-kitchen', featured: true, active: true },
  { id: 'brand-botanica', name: 'Botanica KE', slug: 'botanica-ke', featured: true, active: true },
  { id: 'brand-altus', name: 'Altus Carry', slug: 'altus-carry', featured: true, active: true },
  { id: 'brand-zenbook', name: 'ProBook', slug: 'probook', featured: true, active: true },
];

export const DEMO_STORES: Store[] = [
  {
    id: 'demo-store-nairobi-tech',
    ownerId: 'demo-store-nairobi-tech',
    storeName: 'Nairobi Tech Hub',
    slug: 'nairobi-tech-hub',
    description: 'Authorized distributor of 5G smartphones, ultrabooks, smart TVs, and fast-charging accessories in Nairobi CBD & Westlands.',
    location: 'Nairobi CBD, Moi Avenue',
    status: 'approved',
    verified: true,
    ratingAvg: 4.9,
    totalSalesKES: 2450000,
    isDemo: true,
  },
  {
    id: 'demo-store-savanna-living',
    ownerId: 'demo-store-savanna-living',
    storeName: 'Savanna Home & Kitchen',
    slug: 'savanna-home-kitchen',
    description: 'Modern kitchen appliances, specialty coffee brewers, and durable homeware delivered nationwide.',
    location: 'Kilimani, Nairobi',
    status: 'approved',
    verified: true,
    ratingAvg: 4.8,
    totalSalesKES: 1180000,
    isDemo: true,
  },
  {
    id: 'demo-store-rift-apparel',
    ownerId: 'demo-store-rift-apparel',
    storeName: 'Rift Active & Carry',
    slug: 'rift-active-carry',
    description: 'Performance running footwear, commuter backpacks, and outdoor apparel built for all-terrain trails.',
    location: 'Eldoret & Nairobi',
    status: 'approved',
    verified: true,
    ratingAvg: 4.7,
    totalSalesKES: 890000,
    isDemo: true,
  },
  {
    id: 'demo-store-coast-botanicals',
    ownerId: 'demo-store-coast-botanicals',
    storeName: 'Coast Botanicals KE',
    slug: 'coast-botanicals-ke',
    description: 'Natural East African skincare serums, moisturizers, and organic wellness essentials.',
    location: 'Nyali, Mombasa',
    status: 'approved',
    verified: true,
    ratingAvg: 4.9,
    totalSalesKES: 640000,
    isDemo: true,
  },
];

export const DEMO_PROMOTIONS: Promotion[] = [
  {
    id: 'promo-nairobi-tech',
    title: 'Upgrade Your Everyday Tech & Home',
    subtitle: 'Shop verified sellers with instant M-Pesa checkout and nationwide delivery.',
    ctaText: 'Shop Flash Deals',
    ctaLink: '/deals',
    imageUrl: IMG_HERO_BANNER,
    sortOrder: 1,
    active: true,
  },
  {
    id: 'promo-audio-work',
    title: 'Work & Study Setup Essentials',
    subtitle: 'Save up to 28% on aluminum ultrabooks, ANC headphones, and 30,000mAh power banks.',
    ctaText: 'Browse Computers',
    ctaLink: '/category/computers-accessories',
    imageUrl: IMG_LAPTOP,
    sortOrder: 2,
    active: true,
  },
  {
    id: 'promo-kitchen-coffee',
    title: 'Brew Fresh AA Coffee at Home',
    subtitle: 'Stainless steel kitchen blenders, gooseneck kettles, and home dining collections.',
    ctaText: 'Explore Kitchen',
    ctaLink: '/category/kitchen-dining',
    imageUrl: IMG_KITCHEN,
    sortOrder: 3,
    active: true,
  },
];

export const DEMO_COUPONS: Coupon[] = [
  {
    id: 'ADBAY10',
    code: 'ADBAY10',
    discountType: 'percent',
    discountValue: 10,
    minSpendKES: 3000,
    active: true,
    createdAt: Date.now(),
  },
  {
    id: 'KARIBU500',
    code: 'KARIBU500',
    discountType: 'fixed',
    discountValue: 500,
    minSpendKES: 5000,
    active: true,
    createdAt: Date.now(),
  },
];

export const DEMO_PRODUCTS: Product[] = [
  {
    id: 'demo-prod-smartphone-5g',
    sellerId: 'demo-store-nairobi-tech',
    sellerName: 'Nairobi Tech Hub',
    sellerVerified: true,
    name: 'Titan X50 Pro 5G Smartphone 256GB Forest Titanium',
    slug: 'titan-x50-pro-5g-256gb',
    sku: 'NTH-PH-501',
    categoryId: 'phones-tablets',
    subcategory: '5G Smartphones',
    brand: 'Samsung',
    description:
      'Dual-SIM 5G unlocked flagship smartphone tailored for high-speed 5G networks. Features a 6.7-inch 120Hz AMOLED display, 50MP triple camera system, 5000mAh fast-charging battery, and 256GB UFS storage.',
    specs: {
      Display: '6.7" 120Hz AMOLED',
      Storage: '256GB / 12GB RAM',
      Battery: '5000mAh 45W Fast Charge',
      Network: '5G Dual-SIM Unlocked',
      Warranty: '12 Months East Africa Warranty',
    },
    priceKES: 54999,
    originalPriceKES: 68000,
    discountPercent: 19,
    stock: 24,
    images: [IMG_SMARTPHONE, IMG_POWERBANK],
    variations: [
      { name: 'Storage', options: ['128GB', '256GB', '512GB'] },
      { name: 'Color', options: ['Forest Titanium', 'Obsidian Black'] },
    ],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 250,
    deliveryLocations: ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Nationwide'],
    ratingAvg: 4.6,
    reviewCount: 47,
    salesCount: 310,
    isFlashDeal: true,
    isFeatured: true,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-ultrabook-14',
    sellerId: 'demo-store-nairobi-tech',
    sellerName: 'Nairobi Tech Hub',
    sellerVerified: true,
    name: 'ProBook Air 14" Aluminum Ultrabook Core i7 16GB RAM 512GB SSD',
    slug: 'probook-air-14-aluminum-ultrabook',
    sku: 'NTH-LP-204',
    categoryId: 'computers-accessories',
    subcategory: 'Ultrabooks & Laptops',
    brand: 'ProBook',
    description:
      'Ultra-thin CNC-milled aluminum business laptop with 12-hour battery life, backlit keyboard, USB-C Thunderbolt ports, and anti-glare IPS Full HD panel. Ideal for remote professionals and university students.',
    specs: {
      Processor: 'Intel Core i7 13th Gen',
      Memory: '16GB LPDDR5 RAM',
      Storage: '512GB NVMe SSD',
      Weight: '1.28 kg',
      Warranty: '1 Year Local Service Center',
    },
    priceKES: 78500,
    originalPriceKES: 92000,
    discountPercent: 15,
    stock: 11,
    images: [IMG_LAPTOP, IMG_BACKPACK],
    variations: [{ name: 'Configuration', options: ['16GB / 512GB SSD', '32GB / 1TB SSD'] }],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 250,
    deliveryLocations: ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Nationwide'],
    ratingAvg: 4.3,
    reviewCount: 29,
    salesCount: 129,
    isFlashDeal: true,
    isFeatured: true,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-anc-headphones',
    sellerId: 'demo-store-nairobi-tech',
    sellerName: 'Nairobi Tech Hub',
    sellerVerified: true,
    name: 'StudioQuiet Pro Wireless ANC Over-Ear Headphones 45H Battery',
    slug: 'studioquiet-pro-wireless-anc-headphones',
    sku: 'NTH-AU-118',
    categoryId: 'electronics',
    subcategory: 'Headphones & Audio',
    brand: 'Sony',
    description:
      'Active noise-cancelling Bluetooth 5.3 over-ear headphones with plush memory foam earcups, multipoint pairing, USB-C quick charge, and crystal-clear call microphones.',
    specs: {
      Connectivity: 'Bluetooth 5.3 + 3.5mm Aux',
      Battery: '45 Hours with ANC',
      Charging: 'USB-C (10 min = 5 hrs)',
      Driver: '40mm Dynamic',
    },
    priceKES: 12499,
    originalPriceKES: 16500,
    discountPercent: 24,
    stock: 37,
    images: [IMG_HEADPHONES],
    variations: [{ name: 'Finish', options: ['Matte Charcoal', 'Warm Silver'] }],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 250,
    deliveryLocations: ['Nairobi', 'Mombasa', 'Kisumu', 'Nationwide'],
    ratingAvg: 4.5,
    reviewCount: 118,
    salesCount: 245,
    isFlashDeal: true,
    isFeatured: true,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-smart-tv-55',
    sellerId: 'demo-store-nairobi-tech',
    sellerName: 'Nairobi Tech Hub',
    sellerVerified: true,
    name: 'VisionView 55-Inch 4K UHD Frameless Android Smart TV',
    slug: 'visionview-55-inch-4k-uhd-smart-tv',
    sku: 'NTH-TV-550',
    categoryId: 'electronics',
    subcategory: '4K Smart TVs',
    brand: 'Sony',
    description:
      'Crisp 4K HDR10 entertainment hub with built-in Netflix, YouTube, Showmax, Chromecast, Dolby Audio speakers, and free wall bracket included.',
    specs: {
      Resolution: '3840 x 2160 4K UHD',
      OS: 'Google TV / Android 12',
      Ports: '3x HDMI 2.1, 2x USB',
      Audio: '24W Dolby Audio',
    },
    priceKES: 46900,
    originalPriceKES: 58000,
    discountPercent: 19,
    stock: 9,
    images: [IMG_SMART_TV],
    variations: [{ name: 'Screen Size', options: ['43 Inch', '55 Inch', '65 Inch'] }],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 250,
    deliveryLocations: ['Nairobi', 'Kiambu', 'Nakuru', 'Mombasa'],
    ratingAvg: 4.2,
    reviewCount: 19,
    salesCount: 164,
    isFlashDeal: false,
    isFeatured: true,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-running-sneakers',
    sellerId: 'demo-store-rift-apparel',
    sellerName: 'Rift Active & Carry',
    sellerVerified: true,
    name: 'AeroFly Trail & Road Running Sneakers Forest Knit',
    slug: 'aerofly-trail-road-running-sneakers',
    sku: 'RAC-SH-309',
    categoryId: 'shoes-bags',
    subcategory: 'Running Sneakers',
    brand: 'AeroFly',
    description:
      'Lightweight breathable engineered-mesh running shoes with responsive EVA cushioning and high-traction rubber outsole built for tarmac and Karura trail runs.',
    specs: {
      Upper: 'Breathable Engineered Knit',
      Midsole: 'High-Rebound EVA Foam',
      Outsole: 'All-Terrain Carbon Rubber',
      Weight: '245g (EU 42)',
    },
    priceKES: 5400,
    originalPriceKES: 7200,
    discountPercent: 25,
    stock: 42,
    images: [IMG_SNEAKERS],
    variations: [
      { name: 'Size (EU)', options: ['39', '40', '41', '42', '43', '44'] },
      { name: 'Color', options: ['Forest / White', 'Slate / Amber'] },
    ],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 250,
    deliveryLocations: ['Nairobi', 'Uasin Gishu', 'Nakuru', 'Kisumu', 'Nationwide'],
    ratingAvg: 4.7,
    reviewCount: 164,
    salesCount: 402,
    isFlashDeal: true,
    isFeatured: true,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-kitchen-blender',
    sellerId: 'demo-store-savanna-living',
    sellerName: 'Savanna Home & Kitchen',
    sellerVerified: true,
    name: 'Aurora 1500W Stainless Glass Blender + Coffee Gooseneck Kettle',
    slug: 'aurora-1500w-blender-coffee-kettle-bundle',
    sku: 'SHK-KT-402',
    categoryId: 'kitchen-dining',
    subcategory: 'Blenders & Mixers',
    brand: 'Aurora Kitchen',
    description:
      'Commercial-grade 2.0L borosilicate glass jar blender paired with a hammered stainless gooseneck pour-over kettle for fresh AA coffee mornings.',
    specs: {
      Power: '1500W Copper Motor',
      Capacity: '2.0 Litres Tempered Glass',
      Speeds: '6 Variable + Pulse',
      Kettle: '1.0L 304 Stainless Steel',
    },
    priceKES: 11800,
    originalPriceKES: 14900,
    discountPercent: 21,
    stock: 19,
    images: [IMG_KITCHEN],
    variations: [{ name: 'Bundle', options: ['Blender + Kettle Combo', 'Blender Only'] }],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 300,
    deliveryLocations: ['Nairobi', 'Kiambu', 'Mombasa', 'Nakuru', 'Nationwide'],
    ratingAvg: 4.4,
    reviewCount: 63,
    salesCount: 215,
    isFlashDeal: true,
    isFeatured: true,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-botanical-skincare',
    sellerId: 'demo-store-coast-botanicals',
    sellerName: 'Coast Botanicals KE',
    sellerVerified: true,
    name: 'Botanica Rosehip & Jojoba Facial Serum + Aloe Daily Moisturizer Duo',
    slug: 'botanica-rosehip-facial-serum-moisturizer-duo',
    sku: 'CBK-SK-105',
    categoryId: 'beauty-personal-care',
    subcategory: 'Facial Serums',
    brand: 'Botanica KE',
    description:
      'Dermatologist-tested East African botanical skincare set combining cold-pressed rosehip facial serum (50ml) and hydrating aloe & green tea cream (100ml). Paraben and sulfate free.',
    specs: {
      Volume: '50ml Serum + 100ml Cream',
      SkinType: 'All Skin Types',
      Origin: 'Crafted in East Africa',
    },
    priceKES: 3250,
    originalPriceKES: 4100,
    discountPercent: 21,
    stock: 56,
    images: [IMG_SKINCARE],
    variations: [{ name: 'Set', options: ['Full Duo Set', '50ml Serum Only'] }],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 200,
    deliveryLocations: ['Nairobi', 'Mombasa', 'Kilifi', 'Kisumu', 'Nationwide'],
    ratingAvg: 4.8,
    reviewCount: 204,
    salesCount: 510,
    isFlashDeal: false,
    isFeatured: true,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-leather-backpack',
    sellerId: 'demo-store-rift-apparel',
    sellerName: 'Rift Active & Carry',
    sellerVerified: true,
    name: 'Altus Olive Canvas & Full-Grain Leather 15.6" Laptop Backpack',
    slug: 'altus-olive-canvas-leather-laptop-backpack',
    sku: 'RAC-BG-882',
    categoryId: 'shoes-bags',
    subcategory: 'Leather Backpacks',
    brand: 'Altus Carry',
    description:
      'Water-resistant heavy waxed canvas commuter pack reinforced with genuine cognac leather accents, padded 15.6-inch laptop sleeve, and luggage pass-through.',
    specs: {
      Material: 'Waxed Canvas & Full-Grain Leather',
      LaptopFit: 'Up to 15.6 inch',
      Capacity: '22 Litres',
    },
    priceKES: 6800,
    originalPriceKES: 8500,
    discountPercent: 20,
    stock: 28,
    images: [IMG_BACKPACK],
    variations: [{ name: 'Colorway', options: ['Olive & Cognac', 'Charcoal & Espresso'] }],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 250,
    deliveryLocations: ['Nairobi', 'Mombasa', 'Nakuru', 'Nationwide'],
    ratingAvg: 4.3,
    reviewCount: 38,
    salesCount: 192,
    isFlashDeal: false,
    isFeatured: true,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-powerbank-30000',
    sellerId: 'demo-store-nairobi-tech',
    sellerName: 'Nairobi Tech Hub',
    sellerVerified: true,
    name: 'Anker PowerCore 30,000mAh 65W USB-C PD Fast Charging Power Bank',
    slug: 'anker-powercore-30000mah-65w-power-bank',
    sku: 'NTH-PB-300',
    categoryId: 'phones-tablets',
    subcategory: 'Power Banks',
    brand: 'Anker',
    description:
      'High-capacity 30,000mAh laptop & smartphone power bank featuring smart LED percentage display, 65W USB-C Power Delivery, and braided USB-C cable.',
    specs: {
      Capacity: '30,000mAh / 111Wh',
      Output: '65W USB-C PD + Dual USB-A',
      Display: 'Digital LED Percentage',
    },
    priceKES: 7999,
    originalPriceKES: 9800,
    discountPercent: 18,
    stock: 65,
    images: [IMG_POWERBANK],
    variations: [{ name: 'Color', options: ['Matte Black'] }],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 200,
    deliveryLocations: ['Nairobi', 'Mombasa', 'Kisumu', 'Nakuru', 'Eldoret', 'Nationwide'],
    ratingAvg: 4.6,
    reviewCount: 89,
    salesCount: 780,
    isFlashDeal: true,
    isFeatured: true,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-smart-espresso',
    sellerId: 'demo-store-savanna-living',
    sellerName: 'Savanna Home & Kitchen',
    sellerVerified: true,
    name: 'Barista Home 20-Bar Stainless Espresso & Cappuccino Maker',
    slug: 'barista-home-20-bar-espresso-maker',
    sku: 'SHK-KT-710',
    categoryId: 'kitchen-dining',
    subcategory: 'Coffee Kettles',
    brand: 'Aurora Kitchen',
    description:
      'Compact stainless espresso machine with commercial steam wand, PID temperature stability, and dual-cup portafilter crafted for specialty roasts.',
    specs: {
      Pressure: '20-Bar Italian Pump',
      Tank: '1.5L Removable Water Tank',
      Power: '1350W Rapid Thermoblock',
    },
    priceKES: 24500,
    originalPriceKES: 29900,
    discountPercent: 18,
    stock: 14,
    images: [IMG_HERO_BANNER, IMG_KITCHEN],
    variations: [{ name: 'Plug Type', options: ['UK 3-Pin 240V'] }],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 250,
    deliveryLocations: ['Nairobi', 'Kiambu', 'Mombasa', 'Nakuru'],
    ratingAvg: 4.4,
    reviewCount: 14,
    salesCount: 94,
    isFlashDeal: false,
    isFeatured: false,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-refurb-ultrabook',
    sellerId: 'demo-store-nairobi-tech',
    sellerName: 'Nairobi Tech Hub',
    sellerVerified: true,
    name: 'ProBook 13" Certified Refurbished Ultrabook 8GB RAM 256GB SSD',
    slug: 'probook-13-certified-refurbished-ultrabook',
    sku: 'NTH-LP-108R',
    categoryId: 'computers-accessories',
    subcategory: 'Ultrabooks & Laptops',
    brand: 'ProBook',
    description:
      'Grade-A professionally refurbished business laptop tested in Nairobi with fresh battery health (>90%), genuine OS license, and 6-month seller warranty.',
    specs: {
      Condition: 'Grade-A Refurbished',
      Memory: '8GB DDR4',
      Storage: '256GB SSD',
      Warranty: '6 Months Seller Warranty',
    },
    priceKES: 34500,
    originalPriceKES: 45000,
    discountPercent: 23,
    stock: 16,
    images: [IMG_LAPTOP],
    variations: [{ name: 'Grade', options: ['Grade A Clean'] }],
    condition: 'refurbished',
    freeDelivery: false,
    deliveryFeeKES: 250,
    deliveryLocations: ['Nairobi', 'Mombasa', 'Kisumu', 'Nationwide'],
    ratingAvg: 4.6,
    reviewCount: 39,
    salesCount: 112,
    isFlashDeal: false,
    isFeatured: false,
    isDemo: true,
    status: 'active',
  },
  {
    id: 'demo-prod-gym-bundle',
    sellerId: 'demo-store-rift-apparel',
    sellerName: 'Rift Active & Carry',
    sellerVerified: true,
    name: 'AeroFly Marathon Trainer + Commuter Hydration Pack',
    slug: 'aerofly-marathon-trainer-pack',
    sku: 'RAC-SP-420',
    categoryId: 'sports-outdoors',
    subcategory: 'Football & Athletics',
    brand: 'AeroFly',
    description:
      'High-breathability distance running trainer built for Nairobi half-marathons and weekend Ngong Hills trail sessions.',
    specs: {
      Drop: '8mm Heel-to-Toe',
      Cushion: 'Dual-Density Foam',
    },
    priceKES: 6200,
    originalPriceKES: 7800,
    discountPercent: 21,
    stock: 22,
    images: [IMG_SNEAKERS, IMG_BACKPACK],
    variations: [{ name: 'Size (EU)', options: ['40', '41', '42', '43', '44'] }],
    condition: 'new',
    freeDelivery: false,
    deliveryFeeKES: 250,
    deliveryLocations: ['Nairobi', 'Eldoret', 'Nakuru', 'Nationwide'],
    ratingAvg: 4.8,
    reviewCount: 52,
    salesCount: 147,
    isFlashDeal: false,
    isFeatured: false,
    isDemo: true,
    status: 'active',
  },
];

let seedInProgress = false;

export async function seedDemoCatalogToFirestore(): Promise<boolean> {
  if (seedInProgress) return false;
  seedInProgress = true;
  try {
    const existingCats = await getDocs(query(collection(db, 'categories'), limit(1)));
    if (!existingCats.empty) {
      return false;
    }

    const batch = writeBatch(db);

    for (const cat of DEMO_CATEGORIES) {
      batch.set(doc(db, 'categories', cat.id), {
        name: cat.name,
        slug: cat.slug,
        iconName: cat.iconName || 'Tag',
        subcategories: cat.subcategories,
        commissionRate: cat.commissionRate,
        sortOrder: cat.sortOrder,
        active: cat.active,
        updatedAt: serverTimestamp(),
      });
    }

    for (const brand of DEMO_BRANDS) {
      batch.set(doc(db, 'brands', brand.id), {
        name: brand.name,
        slug: brand.slug,
        featured: brand.featured,
        active: brand.active,
      });
    }

    for (const store of DEMO_STORES) {
      batch.set(doc(db, 'stores', store.id), {
        ownerId: store.ownerId,
        storeName: store.storeName,
        slug: store.slug,
        description: store.description,
        location: store.location,
        status: store.status,
        verified: store.verified,
        ratingAvg: store.ratingAvg ?? 4.8,
        totalSalesKES: store.totalSalesKES ?? 0,
        isDemo: true,
        updatedAt: serverTimestamp(),
      });
    }

    for (const promo of DEMO_PROMOTIONS) {
      batch.set(doc(db, 'promotions', promo.id), {
        title: promo.title,
        subtitle: promo.subtitle || '',
        ctaText: promo.ctaText,
        ctaLink: promo.ctaLink,
        imageUrl: promo.imageUrl,
        sortOrder: promo.sortOrder,
        active: promo.active,
      });
    }

    for (const coupon of DEMO_COUPONS) {
      batch.set(doc(db, 'coupons', coupon.id), {
        code: coupon.code,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        minSpendKES: coupon.minSpendKES,
        active: coupon.active,
        createdAt: serverTimestamp(),
      });
    }

    for (const prod of DEMO_PRODUCTS) {
      batch.set(doc(db, 'products', prod.id), {
        sellerId: prod.sellerId,
        sellerName: prod.sellerName,
        sellerVerified: prod.sellerVerified,
        name: prod.name,
        slug: prod.slug,
        sku: prod.sku,
        categoryId: prod.categoryId,
        subcategory: prod.subcategory || '',
        brand: prod.brand || '',
        description: prod.description,
        specs: prod.specs || {},
        priceKES: prod.priceKES,
        originalPriceKES: prod.originalPriceKES || prod.priceKES,
        discountPercent: prod.discountPercent || 0,
        stock: prod.stock,
        images: prod.images,
        variations: prod.variations || [],
        condition: prod.condition,
        freeDelivery: prod.freeDelivery,
        deliveryFeeKES: prod.deliveryFeeKES ?? 250,
        deliveryLocations: prod.deliveryLocations || ['Nationwide'],
        ratingAvg: prod.ratingAvg ?? 4.8,
        reviewCount: prod.reviewCount ?? 0,
        salesCount: prod.salesCount ?? 0,
        isFlashDeal: Boolean(prod.isFlashDeal),
        isFeatured: Boolean(prod.isFeatured),
        isDemo: true,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'settings', 'marketplace'), {
      ...INITIAL_SETTINGS,
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'siteContent', 'global'), {
      announcementEnabled: DEFAULT_SITE_CONTENT.announcementEnabled,
      announcementText: DEFAULT_SITE_CONTENT.announcementText,
      announcementLink: DEFAULT_SITE_CONTENT.announcementLink,
      homepageHeadline: DEFAULT_SITE_CONTENT.homepageHeadline,
      homepageSubheadline: DEFAULT_SITE_CONTENT.homepageSubheadline,
      contactEmail: DEFAULT_SITE_CONTENT.contactEmail,
      contactPhone: DEFAULT_SITE_CONTENT.contactPhone,
      seoDefaultTitle: DEFAULT_SITE_CONTENT.seoDefaultTitle,
      seoDefaultDescription: DEFAULT_SITE_CONTENT.seoDefaultDescription,
      seoKeywords: DEFAULT_SITE_CONTENT.seoKeywords,
      updatedAt: serverTimestamp(),
    });

    for (const page of DEMO_CMS_PAGES) {
      batch.set(doc(db, 'cmsPages', page.id), {
        slug: page.slug,
        title: page.title,
        content: page.content,
        metaTitle: page.metaTitle || page.title,
        metaDescription: page.metaDescription || '',
        published: page.published,
        updatedAt: serverTimestamp(),
      });
    }

    for (const roleDef of DEFAULT_ROLE_DEFINITIONS) {
      batch.set(doc(db, 'roles', roleDef.id), {
        name: roleDef.name,
        slug: roleDef.slug,
        description: roleDef.description,
        isSystem: roleDef.isSystem,
        isAdminTier: roleDef.isAdminTier,
        permissions: roleDef.permissions,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return true;
  } catch (err) {
    console.error('Seed catalog failed:', err);
    return false;
  } finally {
    seedInProgress = false;
  }
}

let logisticsEngineSeedInProgress = false;

export async function seedDefaultLogisticsEngineIfEmpty(): Promise<boolean> {
  if (logisticsEngineSeedInProgress) return false;
  logisticsEngineSeedInProgress = true;
  try {
    const [existingCompanies, existingZones, existingMethods, existingRates, existingStations] = await Promise.all([
      getDocs(query(collection(db, 'logistics_companies'), limit(1))),
      getDocs(query(collection(db, 'delivery_zones'), limit(1))),
      getDocs(query(collection(db, 'delivery_methods'), limit(1))),
      getDocs(query(collection(db, 'delivery_rates'), limit(1))),
      getDocs(query(collection(db, 'pickup_stations'), limit(1))),
    ]);

    if (
      !existingCompanies.empty &&
      !existingZones.empty &&
      !existingMethods.empty &&
      !existingRates.empty &&
      !existingStations.empty
    ) {
      return false;
    }

    const {
      DEFAULT_ADBAY_COMPANY,
      DEFAULT_ADBAY_COMPANY_ID,
      DEFAULT_LOGISTICS_BRANCHES,
      DEFAULT_DELIVERY_ZONES,
      DEFAULT_DELIVERY_METHODS,
      DEFAULT_DELIVERY_RATES,
      DEFAULT_PICKUP_STATIONS,
    } = await import('./kenyaLocations');

    const writes: Array<{ col: string; id: string; data: Record<string, unknown> }> = [];

    if (existingCompanies.empty) {
      writes.push({
        col: 'logistics_companies',
        id: DEFAULT_ADBAY_COMPANY_ID,
        data: {
          ...DEFAULT_ADBAY_COMPANY,
          deliveryCapabilities: [...DEFAULT_ADBAY_COMPANY.deliveryCapabilities],
          serviceCounties: [...DEFAULT_ADBAY_COMPANY.serviceCounties],
          serviceTowns: [...DEFAULT_ADBAY_COMPANY.serviceTowns],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
      });
      for (const branch of DEFAULT_LOGISTICS_BRANCHES) {
        writes.push({
          col: 'logistics_branches',
          id: branch.id,
          data: {
            ...branch,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    if (existingZones.empty) {
      for (const zone of DEFAULT_DELIVERY_ZONES) {
        writes.push({
          col: 'delivery_zones',
          id: zone.id,
          data: {
            ...zone,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    if (existingMethods.empty) {
      for (const method of DEFAULT_DELIVERY_METHODS) {
        writes.push({
          col: 'delivery_methods',
          id: method.id,
          data: {
            ...method,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    if (existingRates.empty) {
      for (const rate of DEFAULT_DELIVERY_RATES) {
        writes.push({
          col: 'delivery_rates',
          id: rate.id,
          data: {
            ...rate,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    if (existingStations.empty) {
      for (const st of DEFAULT_PICKUP_STATIONS) {
        writes.push({
          col: 'pickup_stations',
          id: st.id,
          data: {
            ...st,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    // Commit in safe batches of <= 400 documents
    for (let i = 0; i < writes.length; i += 400) {
      const chunk = writes.slice(i, i + 400);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.set(doc(db, item.col, item.id), item.data);
      }
      await batch.commit();
    }

    return writes.length > 0;
  } catch (err) {
    console.warn('Logistics engine seed skipped:', err);
    return false;
  } finally {
    logisticsEngineSeedInProgress = false;
  }
}


