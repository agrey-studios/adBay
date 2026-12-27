import type { AppNotification } from '../types/marketplace';

export type NotificationCentreTab = 'all' | 'orders' | 'products' | 'account' | 'seller';
export type NotificationChannelKey = 'in_app' | 'push' | 'email' | 'whatsapp_sms';
export type ProductDigestFrequency = 'daily' | 'weekly' | 'off';

export interface NotificationPreferences {
  orders: {
    inApp: true; // locked ON
    push: boolean;
    whatsappSmsArrived: boolean;
  };
  products: {
    push: boolean;
    emailDigest: ProductDigestFrequency;
  };
  account: {
    inApp: true; // locked ON
    email: true; // locked ON
    push: boolean;
  };
  seller: {
    push: boolean;
  };
  promotions: {
    inApp: boolean;
    push: boolean; // default OFF
    email: boolean; // default OFF
  };
  quietHours: {
    enabled: boolean;
    startHour: number; // 22 = 10pm
    endHour: number; // 7 = 7am
  };
}

export interface NotificationTemplate {
  id: string;
  key:
    | 'order_confirmed'
    | 'order_preparing'
    | 'order_on_the_way_home'
    | 'order_on_the_way_pickup'
    | 'order_arrived_home'
    | 'order_arrived_pickup'
    | 'order_completed'
    | 'order_delay'
    | 'price_drop'
    | 'cart_reminder'
    | 'security_password_changed'
    | 'seller_new_order'
    | 'order_delivered'
    | 'auto_complete_warning'
    | 'seller_payout_released';
  label: string;
  category: Exclude<NotificationCentreTab, 'all'>;
  titleTemplate: string;
  bodyTemplate: string;
  whatsappSmsEnabled: boolean;
  isArrivedOrSecurity?: boolean;
}

export interface GroupedNotificationItem {
  id: string;
  isGroup: boolean;
  groupKey?: string;
  category: Exclude<NotificationCentreTab, 'all'>;
  title: string;
  body: string;
  read: boolean;
  count: number;
  items: AppNotification[];
  link?: string;
  createdAtMs: number;
}

export interface TargetedAnnouncementDraft {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'buyers' | 'sellers' | 'town' | 'category';
  targetValue?: string;
  deepLink: string;
  scheduledFor?: string;
  expiresAt?: string;
  createdAtMs: number;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  orders: {
    inApp: true,
    push: true,
    whatsappSmsArrived: false,
  },
  products: {
    push: true,
    emailDigest: 'daily',
  },
  account: {
    inApp: true,
    email: true,
    push: true,
  },
  seller: {
    push: true,
  },
  promotions: {
    inApp: true,
    push: false, // opt-in only, OFF by default
    email: false, // opt-in only, OFF by default
  },
  quietHours: {
    enabled: true,
    startHour: 22,
    endHour: 7,
  },
};

export const DEFAULT_NOTIFICATION_TEMPLATES: NotificationTemplate[] = [
  {
    id: 'tpl_order_confirmed',
    key: 'order_confirmed',
    label: 'Order Confirmed',
    category: 'orders',
    titleTemplate: 'Order confirmed',
    bodyTemplate:
      '{seller} received your order. Delivery: {delivery_summary}. Estimated {time}.',
    whatsappSmsEnabled: false,
  },
  {
    id: 'tpl_order_preparing',
    key: 'order_preparing',
    label: 'Preparing Order',
    category: 'orders',
    titleTemplate: 'Preparing your order',
    bodyTemplate:
      '{seller} is preparing {product}. We will notify you when it is on the way.',
    whatsappSmsEnabled: false,
  },
  {
    id: 'tpl_order_on_the_way_home',
    key: 'order_on_the_way_home',
    label: 'Out for Delivery (Home)',
    category: 'orders',
    titleTemplate: 'On the way',
    bodyTemplate: 'Your order is out for delivery to {area}.',
    whatsappSmsEnabled: false,
  },
  {
    id: 'tpl_order_on_the_way_pickup',
    key: 'order_on_the_way_pickup',
    label: 'On Way to Pickup Station',
    category: 'orders',
    titleTemplate: 'On the way',
    bodyTemplate: 'Your order is on the way to {station}.',
    whatsappSmsEnabled: false,
  },
  {
    id: 'tpl_order_arrived_home',
    key: 'order_arrived_home',
    label: 'Arrived — Home Delivery',
    category: 'orders',
    titleTemplate: 'Your product has arrived',
    bodyTemplate:
      '{product} has arrived at your set address: {area}. Please confirm you received it.',
    whatsappSmsEnabled: true,
    isArrivedOrSecurity: true,
  },
  {
    id: 'tpl_order_arrived_pickup',
    key: 'order_arrived_pickup',
    label: 'Ready for Pickup — Station',
    category: 'orders',
    titleTemplate: 'Ready for pickup',
    bodyTemplate:
      '{product} has arrived at {station}. Show pickup code {pickup_code} to collect. Open {hours}. Collect within 3 days.',
    whatsappSmsEnabled: true,
    isArrivedOrSecurity: true,
  },
  {
    id: 'tpl_order_completed',
    key: 'order_completed',
    label: 'Order Completed',
    category: 'orders',
    titleTemplate: 'Order completed',
    bodyTemplate: 'You confirmed receipt of {product}. Rate {seller} or shop again.',
    whatsappSmsEnabled: false,
  },
  {
    id: 'tpl_order_delay',
    key: 'order_delay',
    label: 'Delivery Delay / Problem',
    category: 'orders',
    titleTemplate: 'Delivery update',
    bodyTemplate:
      'Seller reported delay/problem: {reason}. New estimate {time}. Contact seller.',
    whatsappSmsEnabled: false,
  },
  {
    id: 'tpl_price_drop',
    key: 'price_drop',
    label: 'Saved Item Price Drop',
    category: 'products',
    titleTemplate: 'Price drop in Saved Items',
    bodyTemplate: '{product} dropped from KES {old_price} to KES {price}.',
    whatsappSmsEnabled: false,
  },
  {
    id: 'tpl_cart_reminder',
    key: 'cart_reminder',
    label: 'Cart Reminder',
    category: 'products',
    titleTemplate: 'Items waiting in your cart',
    bodyTemplate: 'You left {product} in your cart. Complete checkout before stock runs out.',
    whatsappSmsEnabled: false,
  },
  {
    id: 'tpl_security_pw',
    key: 'security_password_changed',
    label: 'Password Changed (Security)',
    category: 'account',
    titleTemplate: 'Security alert: Password changed',
    bodyTemplate:
      'Your Bonlee password was changed. If this was not you, contact c-care@bonlee.co.ke or +254 111 296 955 immediately.',
    whatsappSmsEnabled: true,
    isArrivedOrSecurity: true,
  },
  {
    id: 'tpl_seller_new_order',
    key: 'seller_new_order',
    label: 'Seller: New Order',
    category: 'seller',
    titleTemplate: 'New Bonlee order #{order_id}',
    bodyTemplate: 'Order {order_id} paid to Bonlee ({delivery_summary}). Total: KES {price}. Payout is held until buyer marks Complete (minus 6% product + 6% shipping commission).',
    whatsappSmsEnabled: true,
  },
  {
    id: 'tpl_delivered_buyer',
    key: 'order_delivered',
    label: 'Buyer: Order Delivered',
    category: 'orders',
    titleTemplate: 'Order #{order_id} delivered — please inspect',
    bodyTemplate: 'Your Bonlee order {order_id} is marked Delivered. Please inspect your item, then mark Complete in your Bonlee account or open a dispute if there is any issue. Help: +254 111 296 955.',
    whatsappSmsEnabled: true,
  },
  {
    id: 'tpl_autocomplete_warning',
    key: 'auto_complete_warning',
    label: 'Buyer: Completion Reminder',
    category: 'orders',
    titleTemplate: 'Please review Order #{order_id}',
    bodyTemplate: 'Your Bonlee order {order_id} is awaiting your confirmation. Mark Complete once satisfied, or open a dispute if there is any issue. Support: c-care@bonlee.co.ke.',
    whatsappSmsEnabled: true,
  },
  {
    id: 'tpl_payout_released',
    key: 'seller_payout_released',
    label: 'Seller: Payout Released',
    category: 'seller',
    titleTemplate: 'Payout released for Order #{order_id}',
    bodyTemplate: 'Order {order_id} is Complete. Net payout KES {price} has been released after 6% product + 6% shipping commission. Bonlee Support: c-care@bonlee.co.ke.',
    whatsappSmsEnabled: true,
  },
];

export const NINETY_DAYS_MS = 90 * 24 * 60 * 60 * 1000;
export const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;
export const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
export const MIN_PRICE_DROP_PERCENT = 5;
export const MAX_PROMO_PER_WEEK = 2;

export function interpolateNotificationTemplate(
  template: string,
  variables: Record<string, string | number | undefined>
): string {
  return template.replace(/\{([a-z0-9_]+)\}/gi, (_, key: string) => {
    const val = variables[key];
    return val !== undefined && val !== null ? String(val) : '';
  });
}

export function extractNotificationMs(raw: unknown): number {
  if (!raw) return 0;
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string') {
    const t = new Date(raw).getTime();
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof raw === 'object' && raw !== null) {
    if ('toDate' in raw && typeof (raw as { toDate: () => Date }).toDate === 'function') {
      return (raw as { toDate: () => Date }).toDate().getTime();
    }
    if ('seconds' in raw && typeof (raw as { seconds: number }).seconds === 'number') {
      return (raw as { seconds: number }).seconds * 1000;
    }
  }
  return 0;
}

export function formatRelativeTimeShort(raw: unknown, nowMs = Date.now()): string {
  const ms = extractNotificationMs(raw);
  if (!ms) return '';
  const diffSec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ms).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
}

export function mapNotificationToCategory(n: AppNotification): Exclude<NotificationCentreTab, 'all'> {
  if (n.type === 'order' || n.type === 'payment' || n.type === 'delivery') return 'orders';
  if (n.type === 'seller') return 'seller';
  if (n.type === 'message' || n.type === 'promo') return 'products';
  const text = `${n.title} ${n.body}`.toLowerCase();
  if (
    text.includes('price drop') ||
    text.includes('back in stock') ||
    text.includes('low stock') ||
    text.includes('in your cart') ||
    text.includes('saved items')
  ) {
    return 'products';
  }
  if (
    text.includes('password') ||
    text.includes('login') ||
    text.includes('security') ||
    text.includes('verified') ||
    text.includes('suspended') ||
    text.includes('application')
  ) {
    return 'account';
  }
  return 'account';
}

export function isPriceDropEligible(params: {
  oldPriceKES: number;
  newPriceKES: number;
  lastSentAtMs?: number;
  nowMs?: number;
}): boolean {
  const { oldPriceKES, newPriceKES, lastSentAtMs, nowMs = Date.now() } = params;
  if (oldPriceKES <= 0 || newPriceKES <= 0 || newPriceKES >= oldPriceKES) return false;
  const dropPct = ((oldPriceKES - newPriceKES) / oldPriceKES) * 100;
  if (dropPct < MIN_PRICE_DROP_PERCENT) return false;
  if (lastSentAtMs && nowMs - lastSentAtMs < ONE_WEEK_MS) return false;
  return true;
}

export function isCartReminderEligible(params: {
  cartUpdatedAtMs: number;
  alreadyRemindedForCart: boolean;
  nowMs?: number;
}): boolean {
  if (params.alreadyRemindedForCart) return false;
  const now = params.nowMs ?? Date.now();
  return now - params.cartUpdatedAtMs >= TWENTY_FOUR_HOURS_MS;
}

export function isWithinQuietHours(
  hour24: number,
  quietHours: NotificationPreferences['quietHours']
): boolean {
  if (!quietHours.enabled) return false;
  const h = ((Math.floor(hour24) % 24) + 24) % 24;
  const start = ((Math.floor(quietHours.startHour) % 24) + 24) % 24;
  const end = ((Math.floor(quietHours.endHour) % 24) + 24) % 24;
  if (start === end) return false;
  if (start > end) {
    // Overnight e.g. 22 -> 7
    return h >= start || h < end;
  }
  return h >= start && h < end;
}

export function evaluateNotificationDelivery(params: {
  category: Exclude<NotificationCentreTab, 'all'> | 'promo';
  isArrived?: boolean;
  isSecurity?: boolean;
  preferences: NotificationPreferences;
  currentHour24: number;
  promosSentLast7Days?: number;
  eventDedupeKey?: string;
  recentDedupeKeys?: Set<string>;
}): {
  deliverInApp: boolean;
  deliverPush: boolean;
  deliverEmail: boolean;
  deliverWhatsappSms: boolean;
  blockedReason?: string;
} {
  const {
    category,
    isArrived = false,
    isSecurity = false,
    preferences,
    currentHour24,
    promosSentLast7Days = 0,
    eventDedupeKey,
    recentDedupeKeys,
  } = params;

  if (eventDedupeKey && recentDedupeKeys?.has(eventDedupeKey)) {
    return {
      deliverInApp: false,
      deliverPush: false,
      deliverEmail: false,
      deliverWhatsappSms: false,
      blockedReason: 'duplicate_event',
    };
  }

  const quiet = isWithinQuietHours(currentHour24, preferences.quietHours);
  const bypassQuiet = isArrived || isSecurity;

  if (category === 'account' || isSecurity) {
    return {
      deliverInApp: true, // locked ON
      deliverPush: preferences.account.push && (!quiet || bypassQuiet),
      deliverEmail: true, // locked ON
      deliverWhatsappSms: Boolean(isSecurity && preferences.orders.whatsappSmsArrived),
    };
  }

  if (category === 'orders') {
    return {
      deliverInApp: true, // locked ON
      deliverPush: preferences.orders.push && (!quiet || bypassQuiet),
      deliverEmail: true,
      deliverWhatsappSms: Boolean(isArrived && preferences.orders.whatsappSmsArrived),
    };
  }

  if (category === 'seller') {
    return {
      deliverInApp: true,
      deliverPush: preferences.seller.push && !quiet,
      deliverEmail: false,
      deliverWhatsappSms: false,
    };
  }

  if (category === 'promo') {
    if (promosSentLast7Days >= MAX_PROMO_PER_WEEK) {
      return {
        deliverInApp: false,
        deliverPush: false,
        deliverEmail: false,
        deliverWhatsappSms: false,
        blockedReason: 'promo_weekly_cap',
      };
    }
    return {
      deliverInApp: preferences.promotions.inApp,
      deliverPush: preferences.promotions.push && !quiet,
      deliverEmail: preferences.promotions.email,
      deliverWhatsappSms: false, // NEVER WhatsApp/SMS marketing without explicit separate opt-in
    };
  }

  // products
  return {
    deliverInApp: true,
    deliverPush: preferences.products.push && !quiet,
    deliverEmail: preferences.products.emailDigest !== 'off',
    deliverWhatsappSms: false,
  };
}

/**
 * Strips passwords, OTP codes, and full street addresses from push/SMS preview strings.
 */
export function buildSafePushPreview(rawBody: string, fullHomeAddress?: string): string {
  let clean = rawBody.trim();
  if (fullHomeAddress && fullHomeAddress.trim().length >= 5) {
    const escaped = fullHomeAddress.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    clean = clean.replace(new RegExp(escaped, 'gi'), 'your delivery area');
  }
  clean = clean.replace(/\b(password|passcode|otp)\s*[:=]\s*\S+/gi, '$1: [hidden]');
  return clean.slice(0, 140);
}

/**
 * Keeps notifications for 90 days; auto-hides read non-security notifications older than 90 days.
 */
export function pruneExpiredReadNotifications(
  list: AppNotification[],
  nowMs = Date.now()
): AppNotification[] {
  return list.filter((n) => {
    const ms = extractNotificationMs(n.createdAt);
    if (!ms) return true;
    const isSecurity = /password|security|login|suspended/i.test(`${n.title} ${n.body}`);
    if (isSecurity) return true;
    if (!n.read) return true;
    return nowMs - ms <= NINETY_DAYS_MS;
  });
}

/**
 * Groups similar notifications (e.g., multiple price drops) so the centre stays clean
 * while preserving expandability to view every individual update.
 */
export function groupNotificationsForCentre(
  list: AppNotification[]
): GroupedNotificationItem[] {
  const result: GroupedNotificationItem[] = [];
  const priceDropBucket: AppNotification[] = [];

  for (const n of list) {
    const lower = `${n.title} ${n.body}`.toLowerCase();
    if (lower.includes('price drop')) {
      priceDropBucket.push(n);
      continue;
    }
    result.push({
      id: n.id,
      isGroup: false,
      category: mapNotificationToCategory(n),
      title: n.title,
      body: n.body,
      read: Boolean(n.read),
      count: 1,
      items: [n],
      link: n.link,
      createdAtMs: extractNotificationMs(n.createdAt),
    });
  }

  if (priceDropBucket.length > 1) {
    const latestMs = Math.max(...priceDropBucket.map((i) => extractNotificationMs(i.createdAt)));
    result.push({
      id: `grp_price_drop_${priceDropBucket.length}`,
      isGroup: true,
      groupKey: 'price_drop',
      category: 'products',
      title: `${priceDropBucket.length} price drops in Saved Items`,
      body: priceDropBucket
        .slice(0, 2)
        .map((i) => i.title)
        .join(' • '),
      read: priceDropBucket.every((i) => i.read),
      count: priceDropBucket.length,
      items: priceDropBucket,
      link: '/account?tab=wishlist',
      createdAtMs: latestMs,
    });
  } else if (priceDropBucket.length === 1) {
    const only = priceDropBucket[0];
    result.push({
      id: only.id,
      isGroup: false,
      category: 'products',
      title: only.title,
      body: only.body,
      read: Boolean(only.read),
      count: 1,
      items: [only],
      link: only.link,
      createdAtMs: extractNotificationMs(only.createdAt),
    });
  }

  return result.sort((a, b) => b.createdAtMs - a.createdAtMs);
}

const PREFS_KEY_PREFIX = 'adbay_notif_prefs_v1_';
const ADMIN_TPLS_KEY = 'adbay_admin_notif_templates_v1';
const ADMIN_ANNOUNCEMENTS_KEY = 'adbay_admin_announcements_v1';

export function loadNotificationPreferences(userId?: string | null): NotificationPreferences {
  if (!userId) return structuredClone(DEFAULT_NOTIFICATION_PREFERENCES);
  try {
    const raw = localStorage.getItem(`${PREFS_KEY_PREFIX}${userId}`);
    if (!raw) return structuredClone(DEFAULT_NOTIFICATION_PREFERENCES);
    const parsed = JSON.parse(raw) as Partial<NotificationPreferences>;
    return {
      orders: {
        inApp: true,
        push: parsed.orders?.push ?? true,
        whatsappSmsArrived: Boolean(parsed.orders?.whatsappSmsArrived),
      },
      products: {
        push: parsed.products?.push ?? true,
        emailDigest: parsed.products?.emailDigest ?? 'daily',
      },
      account: {
        inApp: true,
        email: true,
        push: parsed.account?.push ?? true,
      },
      seller: {
        push: parsed.seller?.push ?? true,
      },
      promotions: {
        inApp: parsed.promotions?.inApp ?? true,
        push: Boolean(parsed.promotions?.push),
        email: Boolean(parsed.promotions?.email),
      },
      quietHours: {
        enabled: parsed.quietHours?.enabled ?? true,
        startHour: typeof parsed.quietHours?.startHour === 'number' ? parsed.quietHours.startHour : 22,
        endHour: typeof parsed.quietHours?.endHour === 'number' ? parsed.quietHours.endHour : 7,
      },
    };
  } catch {
    return structuredClone(DEFAULT_NOTIFICATION_PREFERENCES);
  }
}

export function saveNotificationPreferences(
  userId: string,
  prefs: NotificationPreferences
): NotificationPreferences {
  const locked: NotificationPreferences = {
    ...prefs,
    orders: { ...prefs.orders, inApp: true },
    account: { ...prefs.account, inApp: true, email: true },
  };
  try {
    localStorage.setItem(`${PREFS_KEY_PREFIX}${userId}`, JSON.stringify(locked));
  } catch {
    // ignore storage errors
  }
  return locked;
}

export function loadAdminNotificationTemplates(): NotificationTemplate[] {
  try {
    const raw = localStorage.getItem(ADMIN_TPLS_KEY);
    if (!raw) return DEFAULT_NOTIFICATION_TEMPLATES;
    const parsed = JSON.parse(raw) as NotificationTemplate[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_NOTIFICATION_TEMPLATES;
  } catch {
    return DEFAULT_NOTIFICATION_TEMPLATES;
  }
}

export function saveAdminNotificationTemplates(templates: NotificationTemplate[]): void {
  try {
    localStorage.setItem(ADMIN_TPLS_KEY, JSON.stringify(templates));
  } catch {
    // ignore storage errors
  }
}

export function loadAdminAnnouncements(): TargetedAnnouncementDraft[] {
  try {
    const raw = localStorage.getItem(ADMIN_ANNOUNCEMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as TargetedAnnouncementDraft[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveAdminAnnouncements(list: TargetedAnnouncementDraft[]): void {
  try {
    localStorage.setItem(ADMIN_ANNOUNCEMENTS_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}
