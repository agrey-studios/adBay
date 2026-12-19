import { ProductVariation, ProductWeightUnit } from '../types/marketplace';

export interface CategoryFieldDefinition {
  key: string;
  label: string;
  placeholder?: string;
  type?: 'text' | 'select';
  options?: string[];
}

export interface CategoryUploadTemplate {
  title: string;
  uploadGuidance: string;
  defaultWeightUnit: ProductWeightUnit;
  allowedWeightUnits: ProductWeightUnit[];
  weightLabel: string;
  showDimensions: boolean;
  dimensionsPlaceholder: string;
  categoryFields: CategoryFieldDefinition[];
  suggestedSpecs: string[];
  variationPresets: ProductVariation[];
}

export const WEIGHT_UNIT_OPTIONS: Array<{ value: ProductWeightUnit; label: string }> = [
  { value: 'kg', label: 'Kilograms (kg)' },
  { value: 'g', label: 'Grams (g)' },
  { value: 'lb', label: 'Pounds (lb)' },
  { value: 'oz', label: 'Ounces (oz)' },
  { value: 'L', label: 'Liters (L)' },
  { value: 'ml', label: 'Milliliters (ml)' },
  { value: 'pcs', label: 'Pieces / Units (pcs)' },
];

export function convertWeightToKg(value: number, unit: ProductWeightUnit): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  switch (unit) {
    case 'kg':
      return Math.round(value * 1000) / 1000;
    case 'g':
      return Math.round((value / 1000) * 1000) / 1000;
    case 'lb':
      return Math.round(value * 0.453592 * 1000) / 1000;
    case 'oz':
      return Math.round(value * 0.0283495 * 1000) / 1000;
    case 'L':
      return Math.round(value * 1000) / 1000;
    case 'ml':
      return Math.round((value / 1000) * 1000) / 1000;
    case 'pcs':
      return Math.round(value * 0.25 * 1000) / 1000;
    default:
      return Math.round(value * 1000) / 1000;
  }
}

export function formatProductWeight(weightValue?: number, weightUnit?: ProductWeightUnit, weightKg?: number): string {
  if (weightValue && weightValue > 0 && weightUnit) {
    return `${weightValue} ${weightUnit}`;
  }
  if (weightKg && weightKg > 0) {
    return `${weightKg} kg`;
  }
  return '';
}

const DEFAULT_TEMPLATE: CategoryUploadTemplate = {
  title: 'General Product Details',
  uploadGuidance: 'Include clear front/back photos, key specifications, accurate package weight, and delivery terms.',
  defaultWeightUnit: 'kg',
  allowedWeightUnits: ['kg', 'g', 'lb', 'oz', 'L', 'ml', 'pcs'],
  weightLabel: 'Product Weight & Unit',
  showDimensions: true,
  dimensionsPlaceholder: 'e.g. 25 x 18 x 10 cm',
  categoryFields: [
    { key: 'Model', label: 'Model / Edition', placeholder: 'e.g. 2026 Series' },
    { key: 'Material', label: 'Material / Build', placeholder: 'e.g. Aluminum / Cotton / ABS' },
    { key: 'Warranty', label: 'Warranty Coverage', placeholder: 'e.g. 12 Months Official Warranty' },
    { key: 'In the Box', label: 'Package Contents', placeholder: 'e.g. Main item, manual, accessories' },
  ],
  suggestedSpecs: ['Model', 'Material', 'Origin', 'Warranty', 'Certification'],
  variationPresets: [
    { name: 'Color', options: ['Black', 'White', 'Silver', 'Blue'] },
    { name: 'Edition', options: ['Standard', 'Pro Pack'] },
  ],
};

const CATEGORY_TEMPLATES: Record<string, CategoryUploadTemplate> = {
  'phones-tablets': {
    title: 'Phones & Tablets Specifications',
    uploadGuidance: 'Buyers check RAM/storage, battery capacity, SIM slot type, and warranty coverage before purchasing devices.',
    defaultWeightUnit: 'g',
    allowedWeightUnits: ['g', 'kg', 'pcs'],
    weightLabel: 'Device / Package Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 16.2 x 7.7 x 0.8 cm',
    categoryFields: [
      { key: 'Storage & RAM', label: 'Storage & RAM', placeholder: 'e.g. 256GB / 8GB RAM' },
      { key: 'Display', label: 'Display Size & Type', placeholder: 'e.g. 6.7" AMOLED 120Hz' },
      { key: 'Battery & Charging', label: 'Battery & Charging', placeholder: 'e.g. 5000mAh · 45W Fast Charge' },
      { key: 'SIM & Network', label: 'Network & SIM', type: 'select', options: ['5G Dual SIM', '4G LTE Dual SIM', 'Wi-Fi Only', 'eSIM + Physical SIM'] },
      { key: 'Warranty', label: 'Warranty', placeholder: 'e.g. 12 Months Official Manufacturer Warranty' },
      { key: 'In the Box', label: 'What is in the Box', placeholder: 'e.g. Device, USB-C cable, SIM pin, protective case' },
    ],
    suggestedSpecs: ['Processor', 'Camera', 'Operating System', 'Water Resistance', 'USB Port'],
    variationPresets: [
      { name: 'Storage', options: ['128GB', '256GB', '512GB'] },
      { name: 'Color', options: ['Obsidian Black', 'Titanium Silver', 'Midnight Blue', 'Emerald Green'] },
      { name: 'RAM', options: ['6GB', '8GB', '12GB'] },
    ],
  },
  'computers-accessories': {
    title: 'Computing & Hardware Details',
    uploadGuidance: 'List CPU model, RAM, SSD type, screen resolution, and port compatibility clearly.',
    defaultWeightUnit: 'kg',
    allowedWeightUnits: ['kg', 'g', 'lb', 'pcs'],
    weightLabel: 'Hardware / Box Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 32 x 22 x 1.8 cm',
    categoryFields: [
      { key: 'Processor', label: 'Processor / Chipset', placeholder: 'e.g. Intel Core i7 13th Gen / Apple M3' },
      { key: 'RAM', label: 'Memory (RAM)', placeholder: 'e.g. 16GB LPDDR5' },
      { key: 'Storage', label: 'Storage Capacity', placeholder: 'e.g. 512GB NVMe SSD' },
      { key: 'Display', label: 'Screen Size / Resolution', placeholder: 'e.g. 14" FHD+ IPS Anti-Glare' },
      { key: 'Operating System', label: 'Operating System', type: 'select', options: ['Windows 11 Home', 'Windows 11 Pro', 'macOS', 'Linux / FreeDOS', 'Accessory (N/A)'] },
      { key: 'Warranty', label: 'Warranty', placeholder: 'e.g. 12 Months Carry-in Warranty' },
    ],
    suggestedSpecs: ['Graphics', 'Ports', 'Keyboard Layout', 'Battery Life', 'Refresh Rate'],
    variationPresets: [
      { name: 'Configuration', options: ['8GB / 256GB', '16GB / 512GB', '32GB / 1TB'] },
      { name: 'Color', options: ['Space Gray', 'Silver', 'Matte Black'] },
    ],
  },
  electronics: {
    title: 'Electronics & Audio Specs',
    uploadGuidance: 'Specify wattage/output power, voltage/plug compatibility, wireless standards, and warranty.',
    defaultWeightUnit: 'kg',
    allowedWeightUnits: ['kg', 'g', 'lb'],
    weightLabel: 'Appliance / Device Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 123 x 71 x 8 cm',
    categoryFields: [
      { key: 'Power / Output', label: 'Power / Audio Output', placeholder: 'e.g. 120W RMS / 40W ANC' },
      { key: 'Connectivity', label: 'Connectivity & Ports', placeholder: 'e.g. Bluetooth 5.3, HDMI 2.1, Wi-Fi 6' },
      { key: 'Display / Resolution', label: 'Resolution / Panel', placeholder: 'e.g. 4K UHD HDR10+ / N/A' },
      { key: 'Voltage / Power Supply', label: 'Voltage & Plug Type', type: 'select', options: ['220-240V (3-Pin UK/KE Plug)', 'USB-C Rechargeable', 'Universal 110-240V', 'Battery Powered'] },
      { key: 'Warranty', label: 'Warranty Period', placeholder: 'e.g. 24 Months Warranty' },
    ],
    suggestedSpecs: ['Model Number', 'Noise Cancellation', 'Smart OS', 'Playtime / Runtime', 'Remote Included'],
    variationPresets: [
      { name: 'Color', options: ['Black', 'Silver', 'Midnight Blue'] },
      { name: 'Screen Size', options: ['43 Inch', '55 Inch', '65 Inch'] },
    ],
  },
  'fashion-clothing': {
    title: 'Apparel & Sizing Guide',
    uploadGuidance: 'Provide accurate fabric composition, fit style, washing instructions, and available size/color variations.',
    defaultWeightUnit: 'g',
    allowedWeightUnits: ['g', 'kg', 'pcs'],
    weightLabel: 'Garment Weight',
    showDimensions: false,
    dimensionsPlaceholder: 'e.g. Standard folded pack 35 x 25 x 4 cm',
    categoryFields: [
      { key: 'Material / Fabric', label: 'Material / Fabric', placeholder: 'e.g. 100% Organic Cotton / Linen Blend' },
      { key: 'Gender', label: 'Department', type: 'select', options: ['Unisex', 'Men', 'Women', 'Youth'] },
      { key: 'Fit Type', label: 'Fit Style', type: 'select', options: ['Regular Fit', 'Slim Fit', 'Relaxed / Oversized', 'Athletic Fit'] },
      { key: 'Care Instructions', label: 'Care Instructions', placeholder: 'e.g. Machine wash cold, do not bleach' },
      { key: 'Pattern / Style', label: 'Pattern / Neckline', placeholder: 'e.g. Solid Crewneck / Floral Midi' },
    ],
    suggestedSpecs: ['Fabric GSM', 'Closure', 'Season', 'Lining', 'Country of Origin'],
    variationPresets: [
      { name: 'Size', options: ['S', 'M', 'L', 'XL', 'XXL'] },
      { name: 'Color', options: ['Black', 'White', 'Navy', 'Olive', 'Beige'] },
    ],
  },
  'shoes-bags': {
    title: 'Footwear & Bags Attributes',
    uploadGuidance: 'Clarify shoe EU/UK size options, upper & sole materials, and compartment capacity for bags.',
    defaultWeightUnit: 'g',
    allowedWeightUnits: ['g', 'kg', 'pcs'],
    weightLabel: 'Pair / Bag Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 44 x 30 x 16 cm (24L)',
    categoryFields: [
      { key: 'Upper Material', label: 'Outer / Upper Material', placeholder: 'e.g. Full-Grain Leather / Breathable Mesh' },
      { key: 'Sole / Lining', label: 'Sole / Interior Lining', placeholder: 'e.g. Cushioned EVA Rubber / Padded Laptop Sleeve' },
      { key: 'Closure Type', label: 'Closure Type', type: 'select', options: ['Lace-Up', 'Zipper', 'Slip-On', 'Buckle / Snap'] },
      { key: 'Department', label: 'Department', type: 'select', options: ['Unisex', 'Men', 'Women'] },
      { key: 'Water Resistance', label: 'Water Resistance', type: 'select', options: ['Water-Resistant', 'Waterproof', 'Standard'] },
    ],
    suggestedSpecs: ['Capacity (Liters)', 'Fits Laptop Up To', 'Weight Capacity', 'Heel Height', 'Warranty'],
    variationPresets: [
      { name: 'Size (EU)', options: ['EU 38', 'EU 39', 'EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44'] },
      { name: 'Color', options: ['Black', 'Cognac Brown', 'White', 'Navy'] },
    ],
  },
  'home-living': {
    title: 'Home & Living Specifications',
    uploadGuidance: 'Include room dimensions, assembly requirements, and material finish so buyers know it fits their space.',
    defaultWeightUnit: 'kg',
    allowedWeightUnits: ['kg', 'g', 'lb', 'pcs'],
    weightLabel: 'Item / Furniture Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 120 x 60 x 75 cm',
    categoryFields: [
      { key: 'Material', label: 'Primary Material', placeholder: 'e.g. Solid Acacia Wood / Egyptian Cotton' },
      { key: 'Room / Application', label: 'Room / Use', type: 'select', options: ['Living Room', 'Bedroom', 'Dining', 'Patio & Balcony', 'Multi-Purpose'] },
      { key: 'Assembly Required', label: 'Assembly', type: 'select', options: ['Ready to Use', 'Easy Self-Assembly (Tools Included)', 'Technician Assembly Available'] },
      { key: 'Care & Maintenance', label: 'Care Instructions', placeholder: 'e.g. Wipe with damp cloth / Machine washable' },
    ],
    suggestedSpecs: ['Thread Count', 'Color Temperature', 'Finish', 'Load Capacity', 'Warranty'],
    variationPresets: [
      { name: 'Size', options: ['Single', 'Double (4x6)', 'Queen (5x6)', 'King (6x6)'] },
      { name: 'Color / Finish', options: ['Natural Oak', 'Walnut', 'Warm White', 'Charcoal'] },
    ],
  },
  'kitchen-dining': {
    title: 'Kitchen & Appliance Specs',
    uploadGuidance: 'List capacity (Liters/ml), motor wattage, food-grade safety (BPA-Free), and plug voltage.',
    defaultWeightUnit: 'kg',
    allowedWeightUnits: ['kg', 'g', 'L', 'ml', 'pcs'],
    weightLabel: 'Appliance / Set Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 24 x 24 x 42 cm',
    categoryFields: [
      { key: 'Capacity', label: 'Capacity / Pieces', placeholder: 'e.g. 2.0 Liters / 12-Piece Set' },
      { key: 'Power Wattage', label: 'Power (Watts)', placeholder: 'e.g. 1500W (220-240V)' },
      { key: 'Material Grade', label: 'Material & Safety', placeholder: 'e.g. 304 Stainless Steel · BPA-Free' },
      { key: 'Heat / Dishwasher Safe', label: 'Dishwasher / Induction Safe', type: 'select', options: ['Dishwasher Safe', 'Hand Wash Only', 'Induction Compatible', 'Oven & Dishwasher Safe'] },
      { key: 'Warranty', label: 'Warranty', placeholder: 'e.g. 12 Months Replacement Warranty' },
    ],
    suggestedSpecs: ['Blade Type', 'Speed Settings', 'Non-Stick Coating', 'Included Accessories'],
    variationPresets: [
      { name: 'Capacity', options: ['1.5L', '2.0L', '4.5L', '6.0L'] },
      { name: 'Finish', options: ['Brushed Steel', 'Matte Black', 'Cream'] },
    ],
  },
  'beauty-personal-care': {
    title: 'Beauty, Skincare & Fragrance',
    uploadGuidance: 'Specify net volume (ml/g), skin or hair type suitability, active ingredients, and shelf life.',
    defaultWeightUnit: 'ml',
    allowedWeightUnits: ['ml', 'g', 'oz', 'L', 'pcs'],
    weightLabel: 'Net Volume / Weight',
    showDimensions: false,
    dimensionsPlaceholder: 'e.g. 4 x 4 x 12 cm bottle',
    categoryFields: [
      { key: 'Skin / Hair Type', label: 'Suitable Skin / Hair Type', type: 'select', options: ['All Skin Types', 'Oily & Acne-Prone', 'Dry & Sensitive', 'Combination', 'Natural / Curly Hair'] },
      { key: 'Key Ingredients', label: 'Key Active Ingredients', placeholder: 'e.g. 15% Vitamin C, Hyaluronic Acid, Niacinamide' },
      { key: 'Usage Time', label: 'Recommended Usage', placeholder: 'e.g. Morning & Evening after cleansing' },
      { key: 'Shelf Life / PAO', label: 'Shelf Life / Expiry Window', placeholder: 'e.g. 24 Months unopened / 12M after opening' },
    ],
    suggestedSpecs: ['Scent Profile', 'Dermatologist Tested', 'Alcohol / Paraben Free', 'Origin'],
    variationPresets: [
      { name: 'Size / Volume', options: ['30ml', '50ml', '100ml', '250ml'] },
      { name: 'Shade / Variant', options: ['Original', 'Rose Glow', 'Deep Moisture'] },
    ],
  },
  'health-fitness': {
    title: 'Health, Wellness & Fitness',
    uploadGuidance: 'Provide weight/resistance ratings, dosage or serving size if supplements, and safety certifications.',
    defaultWeightUnit: 'kg',
    allowedWeightUnits: ['kg', 'g', 'lb', 'pcs', 'ml'],
    weightLabel: 'Equipment / Pack Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 183 x 61 x 0.6 cm',
    categoryFields: [
      { key: 'Material / Grade', label: 'Material / Composition', placeholder: 'e.g. High-Density TPE / Cast Iron' },
      { key: 'Resistance / Load', label: 'Max Load / Resistance', placeholder: 'e.g. Up to 150 kg / 5–25 kg' },
      { key: 'Target Training', label: 'Primary Activity', placeholder: 'e.g. Strength, Yoga, Cardio, Recovery' },
      { key: 'Warranty', label: 'Warranty', placeholder: 'e.g. 6 Months Warranty' },
    ],
    suggestedSpecs: ['Anti-Slip Grip', 'Waterproof Rating', 'Battery Life', 'Servings Per Container'],
    variationPresets: [
      { name: 'Weight / Resistance', options: ['5 kg', '10 kg', '15 kg', '20 kg'] },
      { name: 'Color', options: ['Jet Black', 'Emerald', 'Slate Gray'] },
    ],
  },
  'baby-kids-toys': {
    title: 'Baby, Kids & Toy Safety',
    uploadGuidance: 'Always list recommended age range, non-toxic/BPA-free certifications, and small-parts warnings.',
    defaultWeightUnit: 'kg',
    allowedWeightUnits: ['kg', 'g', 'pcs', 'ml'],
    weightLabel: 'Item / Pack Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 52 x 38 x 95 cm',
    categoryFields: [
      { key: 'Recommended Age', label: 'Age Range', type: 'select', options: ['0–6 Months', '6–24 Months', '2–4 Years', '5–8 Years', '9+ Years'] },
      { key: 'Safety Standard', label: 'Safety Certification', placeholder: 'e.g. BPA-Free, EN71 / ASTM Certified' },
      { key: 'Material', label: 'Material', placeholder: 'e.g. Food-Grade Silicone / Birch Wood' },
      { key: 'Batteries Required', label: 'Battery / Power', type: 'select', options: ['No Batteries Required', 'USB Rechargeable', 'AA/AAA Batteries Included', 'Batteries Not Included'] },
    ],
    suggestedSpecs: ['Washable', 'Max Child Weight', 'Educational Focus', 'Pieces Count'],
    variationPresets: [
      { name: 'Age / Size', options: ['0-6M', '6-12M', '1-2Y', '3-4Y'] },
      { name: 'Color', options: ['Soft Mint', 'Sky Blue', 'Warm Beige', 'Coral'] },
    ],
  },
  'sports-outdoors': {
    title: 'Sports & Outdoor Gear',
    uploadGuidance: 'Highlight weatherproof ratings, capacity, frame material, and portability weight.',
    defaultWeightUnit: 'kg',
    allowedWeightUnits: ['kg', 'g', 'lb', 'L', 'pcs'],
    weightLabel: 'Gear / Pack Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 210 x 150 x 130 cm pitched',
    categoryFields: [
      { key: 'Sport / Activity', label: 'Sport / Outdoor Use', placeholder: 'e.g. Camping, Cycling, Football, Hiking' },
      { key: 'Weather Rating', label: 'Weather / Waterproof Rating', placeholder: 'e.g. 3000mm Waterproof Ripstop' },
      { key: 'Material', label: 'Build Material', placeholder: 'e.g. 7001 Aluminum Alloy / Polyester' },
      { key: 'Capacity / Persons', label: 'Capacity / Size', placeholder: 'e.g. 2-Person / Size 5 Official' },
    ],
    suggestedSpecs: ['Packed Size', 'UV Protection', 'Frame Weight', 'Carry Bag Included'],
    variationPresets: [
      { name: 'Size', options: ['Small', 'Medium', 'Large'] },
      { name: 'Color', options: ['Forest Green', 'Charcoal', 'Sunset Orange'] },
    ],
  },
  automotive: {
    title: 'Automotive & Accessories',
    uploadGuidance: 'Specify compatible vehicle makes/models, voltage (12V/24V), and installation method.',
    defaultWeightUnit: 'kg',
    allowedWeightUnits: ['kg', 'g', 'L', 'ml', 'pcs'],
    weightLabel: 'Part / Kit Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 18 x 12 x 7 cm',
    categoryFields: [
      { key: 'Vehicle Compatibility', label: 'Vehicle Compatibility', placeholder: 'e.g. Universal 12V / Toyota, Subaru, Mazda' },
      { key: 'Voltage / Rating', label: 'Voltage / Pressure Rating', placeholder: 'e.g. 12V DC · 150 PSI Max' },
      { key: 'Installation Type', label: 'Installation', type: 'select', options: ['Plug & Play (12V Socket)', 'DIY Tool-Free', 'Hardwire / Mechanic Recommended'] },
      { key: 'Part / Model Ref', label: 'Part / OEM Number', placeholder: 'e.g. OEM-7741 / DashPro 4K' },
    ],
    suggestedSpecs: ['Resolution', 'Cable Length', 'Warranty', 'Operating Temperature'],
    variationPresets: [
      { name: 'Fitment / Pack', options: ['Standard 12V', 'Dual Camera Kit', '4-Piece Set'] },
    ],
  },
  'office-stationery': {
    title: 'Office Equipment & Stationery',
    uploadGuidance: 'Include ergonomic adjustment specs, paper size standards (A4/A5), or ink/toner compatibility.',
    defaultWeightUnit: 'kg',
    allowedWeightUnits: ['kg', 'g', 'pcs'],
    weightLabel: 'Item / Carton Weight',
    showDimensions: true,
    dimensionsPlaceholder: 'e.g. 64 x 62 x 118 cm',
    categoryFields: [
      { key: 'Material / Ergonomics', label: 'Material / Design', placeholder: 'e.g. Breathable Mesh & Steel Base / 100gsm Ivory Paper' },
      { key: 'Standard / Format', label: 'Size / Format Standard', placeholder: 'e.g. A4 / High-Back Ergonomic' },
      { key: 'Max Weight / Pages', label: 'Capacity / Load Limit', placeholder: 'e.g. 135 kg / 240 Pages' },
      { key: 'Warranty', label: 'Warranty', placeholder: 'e.g. 24 Months Frame Warranty' },
    ],
    suggestedSpecs: ['Adjustability', 'Connectivity', 'Print Speed', 'Pack Quantity'],
    variationPresets: [
      { name: 'Pack / Edition', options: ['Single', 'Pack of 3', 'Box of 10'] },
      { name: 'Color', options: ['Black', 'Slate Gray', 'Navy'] },
    ],
  },
  'grocery-household': {
    title: 'Grocery, Pantry & Household',
    uploadGuidance: 'Clearly state net weight or liquid volume, origin, dietary notes, and shelf life / storage requirements.',
    defaultWeightUnit: 'g',
    allowedWeightUnits: ['g', 'kg', 'ml', 'L', 'pcs'],
    weightLabel: 'Net Weight / Volume',
    showDimensions: false,
    dimensionsPlaceholder: 'e.g. 18 x 10 x 8 cm pouch',
    categoryFields: [
      { key: 'Origin / Source', label: 'Origin / Producer', placeholder: 'e.g. Nyeri Highlands / Organic Estate' },
      { key: 'Dietary / Ingredients', label: 'Ingredients / Dietary Info', placeholder: 'e.g. 100% Arabica Whole Bean · Vegan' },
      { key: 'Shelf Life', label: 'Shelf Life / Best Before', placeholder: 'e.g. 12 Months from roast date' },
      { key: 'Storage Instructions', label: 'Storage Advice', type: 'select', options: ['Store in a cool dry place', 'Refrigerate after opening', 'Keep airtight away from sunlight'] },
    ],
    suggestedSpecs: ['Roast / Flavor Profile', 'Packaging Type', 'Certification', 'Servings'],
    variationPresets: [
      { name: 'Pack Size', options: ['250g', '500g', '1 kg'] },
      { name: 'Variant', options: ['Whole Bean', 'Ground Filter', 'French Press'] },
    ],
  },
};

export function getCategoryUploadTemplate(categoryId: string, categoryName?: string): CategoryUploadTemplate {
  if (categoryId && CATEGORY_TEMPLATES[categoryId]) {
    return CATEGORY_TEMPLATES[categoryId];
  }
  const normalized = (categoryName || categoryId || '').toLowerCase();
  if (normalized.includes('phone') || normalized.includes('tablet')) return CATEGORY_TEMPLATES['phones-tablets'];
  if (normalized.includes('computer') || normalized.includes('laptop')) return CATEGORY_TEMPLATES['computers-accessories'];
  if (normalized.includes('electronic') || normalized.includes('tv') || normalized.includes('audio')) return CATEGORY_TEMPLATES['electronics'];
  if (normalized.includes('fashion') || normalized.includes('cloth')) return CATEGORY_TEMPLATES['fashion-clothing'];
  if (normalized.includes('shoe') || normalized.includes('bag')) return CATEGORY_TEMPLATES['shoes-bags'];
  if (normalized.includes('home') || normalized.includes('living')) return CATEGORY_TEMPLATES['home-living'];
  if (normalized.includes('kitchen') || normalized.includes('dining')) return CATEGORY_TEMPLATES['kitchen-dining'];
  if (normalized.includes('beauty') || normalized.includes('skin')) return CATEGORY_TEMPLATES['beauty-personal-care'];
  if (normalized.includes('health') || normalized.includes('fitness')) return CATEGORY_TEMPLATES['health-fitness'];
  if (normalized.includes('baby') || normalized.includes('toy')) return CATEGORY_TEMPLATES['baby-kids-toys'];
  if (normalized.includes('sport') || normalized.includes('outdoor')) return CATEGORY_TEMPLATES['sports-outdoors'];
  if (normalized.includes('auto') || normalized.includes('car')) return CATEGORY_TEMPLATES['automotive'];
  if (normalized.includes('office') || normalized.includes('stationery')) return CATEGORY_TEMPLATES['office-stationery'];
  if (normalized.includes('grocery') || normalized.includes('food')) return CATEGORY_TEMPLATES['grocery-household'];
  return DEFAULT_TEMPLATE;
}
