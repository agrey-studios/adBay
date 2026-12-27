import { KENYA_COUNTIES } from '../data/kenyaLocations';

export function formatKES(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `KSh ${safe.toLocaleString('en-KE')}`;
}

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

export function formatTimestamp(value: unknown): string {
  if (!value) return 'Just now';
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    return (value as { toDate: () => Date }).toDate().toLocaleDateString('en-KE', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }
  if (value instanceof Date) {
    return value.toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  if (typeof value === 'number') {
    return new Date(value).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  return String(value);
}

export function formatDateTime(value: unknown): string {
  if (!value) return '';
  let date: Date | null = null;
  if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'number') {
    date = new Date(value);
  }
  if (!date || Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-KE', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const DELIVERY_COUNTIES = [...KENYA_COUNTIES, 'Nationwide'];

export function getVehicleTypeLabel(type?: string): string {
  switch (type) {
    case 'boda':
      return 'Boda Boda';
    case 'motorbike':
      return 'Motorbike / Boda';
    case 'van':
      return 'Delivery Van';
    case 'pickup':
      return 'Pickup Truck';
    case 'truck':
      return 'Cargo Truck';
    case 'bicycle':
      return 'Bicycle Rider';
    default:
      return type || 'Delivery Vehicle';
  }
}

export const ADMIN_EMAIL = 'oumameshack@yahoo.com';

export const LOW_STOCK_THRESHOLD = 15;

export function getStockStatusLabel(stock: number): {
  label: string;
  isOutOfStock: boolean;
  isLowStock: boolean;
} {
  const safeStock = Number.isFinite(stock) ? Math.max(0, Math.floor(stock)) : 0;
  if (safeStock <= 0) {
    return { label: 'Out of Stock', isOutOfStock: true, isLowStock: false };
  }
  if (safeStock < LOW_STOCK_THRESHOLD) {
    return { label: 'Few items left', isOutOfStock: false, isLowStock: true };
  }
  return { label: 'In Stock', isOutOfStock: false, isLowStock: false };
}

export interface OrderModeSummary {
  shippingModeLabel: string;
  pickupCollectionLabel: string;
  carrierLabel: string;
  isPickupStation: boolean;
}

export function getOrderModeSummary(params: {
  deliveryMethod?: string;
  deliveryMethodCode?: string;
  fulfilmentMethod?: string;
  pickupPointName?: string;
  pickupPointId?: string;
  logisticsCompanyName?: string;
  thirdPartyProvider?: string;
}): OrderModeSummary {
  const {
    deliveryMethod,
    deliveryMethodCode,
    fulfilmentMethod,
    pickupPointName,
    pickupPointId,
    logisticsCompanyName,
    thirdPartyProvider,
  } = params;

  const isPickupStation =
    deliveryMethod === 'pickup' ||
    deliveryMethodCode === 'pickup_station' ||
    fulfilmentMethod === 'pickup_station' ||
    Boolean(pickupPointName) ||
    Boolean(pickupPointId);

  const isOfficeDelivery = !isPickupStation && deliveryMethodCode === 'office_delivery';

  const shippingModeLabel =
    deliveryMethod === 'express'
      ? 'Express Dispatch'
      : isPickupStation || deliveryMethod === 'pickup'
        ? 'Pick Up Station'
        : isOfficeDelivery
          ? 'Office Delivery'
          : 'Home Delivery';

  const pickupCollectionLabel = isPickupStation
    ? pickupPointName
      ? `Pick Up Station: ${pickupPointName}`
      : 'Pick Up Station Collection'
    : isOfficeDelivery
      ? 'Office / Reception Delivery'
      : 'Doorstep Delivery';

  let carrierLabel = 'Bonlee Fulfilment';
  if (fulfilmentMethod === 'logistics_partner' || logisticsCompanyName) {
    carrierLabel = logisticsCompanyName ? `Logistics: ${logisticsCompanyName}` : 'Logistics Partner';
  } else if (fulfilmentMethod === 'seller_managed') {
    carrierLabel = 'Seller Direct Delivery';
  } else if (fulfilmentMethod === 'third_party' || thirdPartyProvider) {
    carrierLabel = thirdPartyProvider ? `3rd-Party: ${thirdPartyProvider}` : 'Third-Party Carrier';
  } else if (fulfilmentMethod === 'pickup_station' || isPickupStation) {
    carrierLabel = logisticsCompanyName ? `Logistics Hub: ${logisticsCompanyName}` : 'Bonlee Pick Up Hub';
  } else if (fulfilmentMethod === 'adbay_courier') {
    carrierLabel = 'Bonlee Courier';
  }

  return {
    shippingModeLabel,
    pickupCollectionLabel,
    carrierLabel,
    isPickupStation,
  };
}

export function normalizeSearchQuery(rawQuery: string): string {
  return String(rawQuery || '')
    .trim()
    .toLowerCase()
    .replace(/^#/, '');
}

export function matchesProductSearch(
  product: {
    id?: string;
    sku?: string;
    name?: string;
    brand?: string;
    categoryId?: string;
    subcategory?: string;
    sellerName?: string;
    handlingTags?: string[];
  },
  rawQuery: string
): boolean {
  const q = normalizeSearchQuery(rawQuery);
  if (!q) return true;
  const fields = [
    product.id,
    product.sku,
    product.name,
    product.brand,
    product.categoryId,
    product.subcategory,
    product.sellerName,
    ...(Array.isArray(product.handlingTags) ? product.handlingTags : []),
  ];
  return fields.some((val) => typeof val === 'string' && val.toLowerCase().includes(q));
}

export function matchesOrderSearch(
  record: {
    id?: string;
    orderNumber?: string;
    orderId?: string;
    parentOrderId?: string;
    suborderId?: string;
    trackingCode?: string;
    trackingReference?: string;
    paymentRef?: string;
    sellerName?: string;
    deliveryCounty?: string;
    pickupPointName?: string;
    logisticsCompanyName?: string;
    courierName?: string;
    items?: Array<{ productId?: string; sku?: string; name?: string }>;
    extraFields?: Array<string | undefined>;
  },
  rawQuery: string
): boolean {
  const q = normalizeSearchQuery(rawQuery);
  if (!q) return true;
  const directFields = [
    record.orderNumber,
    record.id,
    record.orderId,
    record.parentOrderId,
    record.suborderId,
    record.trackingCode,
    record.trackingReference,
    record.paymentRef,
    record.sellerName,
    record.deliveryCounty,
    record.pickupPointName,
    record.logisticsCompanyName,
    record.courierName,
    ...(Array.isArray(record.extraFields) ? record.extraFields : []),
  ];
  if (directFields.some((val) => typeof val === 'string' && val.toLowerCase().includes(q))) {
    return true;
  }
  if (Array.isArray(record.items)) {
    return record.items.some((item) =>
      [item.productId, item.sku, item.name].some(
        (val) => typeof val === 'string' && val.toLowerCase().includes(q)
      )
    );
  }
  return false;
}
