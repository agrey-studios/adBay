export type DashboardBrandingKey =
  | 'customer'
  | 'seller'
  | 'logistics'
  | 'courier_company'
  | 'courier'
  | 'station'
  | 'admin';

const STORAGE_PREFIX = 'adbay_dashboard_avatar_v1:';

function buildKey(uid: string, dashboardKey: DashboardBrandingKey, entityId?: string): string {
  return `${STORAGE_PREFIX}${uid}:${dashboardKey}:${entityId || 'default'}`;
}

export function getStoredDashboardAvatar(
  uid: string | undefined,
  dashboardKey: DashboardBrandingKey,
  entityId?: string
): string {
  if (!uid || typeof window === 'undefined') return '';
  try {
    return window.localStorage.getItem(buildKey(uid, dashboardKey, entityId)) || '';
  } catch {
    return '';
  }
}

export function setStoredDashboardAvatar(
  uid: string | undefined,
  dashboardKey: DashboardBrandingKey,
  url: string,
  entityId?: string
): void {
  if (!uid || typeof window === 'undefined') return;
  try {
    const key = buildKey(uid, dashboardKey, entityId);
    if (url.trim()) {
      window.localStorage.setItem(key, url.trim());
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getDashboardBrandingLabel(dashboardKey: DashboardBrandingKey): string {
  switch (dashboardKey) {
    case 'admin':
      return 'Admin Dashboard Logo / Photo';
    case 'seller':
      return 'Store Logo / Seller Avatar';
    case 'logistics':
      return 'Logistics Company Logo';
    case 'courier_company':
      return 'Courier Company Logo';
    case 'courier':
      return 'Courier / Rider Photo';
    case 'station':
      return 'Pickup Station Logo';
    case 'customer':
    default:
      return 'Account Profile Photo';
  }
}
