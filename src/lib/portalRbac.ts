import {
  LogisticsPortalPermission,
  LogisticsPortalRole,
  PortalMembership,
  PortalType,
  SellerPortalPermission,
  SellerPortalRole,
} from '../types/marketplace';

export interface PortalRoleMeta<RoleId extends string = string, Perm extends string = string> {
  id: RoleId;
  label: string;
  description: string;
  permissions: Perm[];
}

export const SELLER_PORTAL_PERMISSION_LABELS: Record<SellerPortalPermission, string> = {
  'seller:overview': 'Store Overview',
  'seller:products': 'Products & Listings',
  'seller:inventory': 'Inventory & Stock',
  'seller:orders': 'Orders & Fulfilment',
  'seller:messages': 'Buyer Messages',
  'seller:promotions': 'Promotions & Coupons',
  'seller:reviews': 'Reviews & Replies',
  'seller:earnings': 'Earnings Ledger',
  'seller:payouts': 'Request Payouts',
  'seller:settings': 'Store Settings',
  'seller:documents': 'Compliance Docs',
  'seller:verification': 'Store Verification',
  'seller:support': 'Support Tickets',
  'seller:team': 'Team & Roles',
};

export const LOGISTICS_PORTAL_PERMISSION_LABELS: Record<LogisticsPortalPermission, string> = {
  'logistics:overview': 'Fleet Overview',
  'logistics:shipments': 'Shipments & POD',
  'logistics:stations': 'Pickup Stations',
  'logistics:routes': 'Routes & Zones',
  'logistics:pricing': 'Rates & Shipping Info',
  'logistics:documents': 'Company Docs',
  'logistics:verification': 'Verification Badge',
  'logistics:profile': 'Company Profile',
  'logistics:team': 'Team & Roles',
};

export const SELLER_PORTAL_ROLES: PortalRoleMeta<SellerPortalRole, SellerPortalPermission>[] = [
  {
    id: 'owner',
    label: 'Vendor Owner',
    description: 'Full access across catalog, orders, finances, payouts, store settings, and staff permissions.',
    permissions: [
      'seller:overview',
      'seller:products',
      'seller:inventory',
      'seller:orders',
      'seller:messages',
      'seller:promotions',
      'seller:reviews',
      'seller:earnings',
      'seller:payouts',
      'seller:settings',
      'seller:documents',
      'seller:verification',
      'seller:support',
      'seller:team',
    ],
  },
  {
    id: 'store_manager',
    label: 'Store Manager',
    description: 'Manages daily store operations, catalog, orders, promos, settings, and staff.',
    permissions: [
      'seller:overview',
      'seller:products',
      'seller:inventory',
      'seller:orders',
      'seller:messages',
      'seller:promotions',
      'seller:reviews',
      'seller:earnings',
      'seller:settings',
      'seller:documents',
      'seller:support',
      'seller:team',
    ],
  },
  {
    id: 'product_manager',
    label: 'Product Manager',
    description: 'Creates and edits product listings, pricing, images, categories, and stock inventory.',
    permissions: [
      'seller:overview',
      'seller:products',
      'seller:inventory',
      'seller:promotions',
    ],
  },
  {
    id: 'order_manager',
    label: 'Order Manager',
    description: 'Processes customer orders, updates fulfilment progress, handles messages, and resolves order issues.',
    permissions: [
      'seller:overview',
      'seller:orders',
      'seller:messages',
      'seller:reviews',
      'seller:support',
    ],
  },
  {
    id: 'finance_viewer',
    label: 'Finance Viewer',
    description: 'Read-only visibility into store sales, commissions, orders, and settlement statements (cannot request payouts).',
    permissions: [
      'seller:overview',
      'seller:orders',
      'seller:earnings',
    ],
  },
  {
    id: 'inventory_catalog',
    label: 'Inventory & Catalog (Legacy)',
    description: 'Creates/edits product listings, manages stock restocks, and runs coupon promos.',
    permissions: [
      'seller:overview',
      'seller:products',
      'seller:inventory',
      'seller:promotions',
    ],
  },
  {
    id: 'order_fulfillment',
    label: 'Order & Fulfilment (Legacy)',
    description: 'Processes customer orders, updates shipping progress, and answers buyer inquiries.',
    permissions: [
      'seller:overview',
      'seller:orders',
      'seller:messages',
      'seller:reviews',
      'seller:support',
    ],
  },
  {
    id: 'finance_payouts',
    label: 'Finance & Payouts',
    description: 'Audits commission statements, tracks suborder revenue, and submits payout requests.',
    permissions: [
      'seller:overview',
      'seller:orders',
      'seller:earnings',
      'seller:payouts',
    ],
  },
  {
    id: 'support_comms',
    label: 'Customer Support',
    description: 'Handles buyer chats, review replies, order tracking queries, and support tickets.',
    permissions: [
      'seller:overview',
      'seller:orders',
      'seller:messages',
      'seller:reviews',
      'seller:support',
    ],
  },
];

export const LOGISTICS_PORTAL_ROLES: PortalRoleMeta<LogisticsPortalRole, LogisticsPortalPermission>[] = [
  {
    id: 'owner',
    label: 'Company Owner',
    description: 'Full administrative control over fleet operations, routes, rates, compliance, and team.',
    permissions: [
      'logistics:overview',
      'logistics:shipments',
      'logistics:stations',
      'logistics:routes',
      'logistics:pricing',
      'logistics:documents',
      'logistics:verification',
      'logistics:profile',
      'logistics:team',
    ],
  },
  {
    id: 'operations_manager',
    label: 'Operations Manager',
    description: 'Coordinates dispatches, pickup stations, route zones, shipping rates, and staff.',
    permissions: [
      'logistics:overview',
      'logistics:shipments',
      'logistics:stations',
      'logistics:routes',
      'logistics:pricing',
      'logistics:profile',
      'logistics:team',
    ],
  },
  {
    id: 'dispatcher',
    label: 'Fleet Dispatcher',
    description: 'Tracks active shipments, updates transit milestones, and checks coverage routes.',
    permissions: [
      'logistics:overview',
      'logistics:shipments',
      'logistics:routes',
    ],
  },
  {
    id: 'station_agent',
    label: 'Pickup Station Agent',
    description: 'Manages pickup station desks, parcel readiness, and buyer pickup code handoffs.',
    permissions: [
      'logistics:overview',
      'logistics:shipments',
      'logistics:stations',
    ],
  },
  {
    id: 'pricing_manager',
    label: 'Routes & Pricing Manager',
    description: 'Configures route zones, served towns, station fees, shipping rates, and ETAs.',
    permissions: [
      'logistics:overview',
      'logistics:routes',
      'logistics:pricing',
      'logistics:stations',
    ],
  },
  {
    id: 'compliance_officer',
    label: 'Compliance & Profile',
    description: 'Maintains fleet registration records, verification documents, and company bio.',
    permissions: [
      'logistics:overview',
      'logistics:documents',
      'logistics:verification',
      'logistics:profile',
    ],
  },
];

export const SELLER_TAB_PERMISSIONS: Record<string, SellerPortalPermission> = {
  overview: 'seller:overview',
  products: 'seller:products',
  add_product: 'seller:products',
  categories: 'seller:products',
  inventory: 'seller:inventory',
  orders: 'seller:orders',
  fulfilment: 'seller:orders',
  messages: 'seller:messages',
  promotions: 'seller:promotions',
  coupons: 'seller:promotions',
  reviews: 'seller:reviews',
  analytics: 'seller:overview',
  earnings: 'seller:earnings',
  payouts: 'seller:payouts',
  settings: 'seller:settings',
  documents: 'seller:documents',
  verification: 'seller:verification',
  support: 'seller:support',
  team: 'seller:team',
};

export const LOGISTICS_TAB_PERMISSIONS: Record<string, LogisticsPortalPermission> = {
  overview: 'logistics:overview',
  shipments: 'logistics:shipments',
  dispatch: 'logistics:shipments',
  branches: 'logistics:stations',
  hubs: 'logistics:stations',
  stations: 'logistics:stations',
  drivers: 'logistics:shipments',
  vehicles: 'logistics:shipments',
  routes: 'logistics:routes',
  rates: 'logistics:pricing',
  pricing: 'logistics:pricing',
  gps: 'logistics:shipments',
  settlements: 'logistics:pricing',
  reports: 'logistics:overview',
  documents: 'logistics:documents',
  verification: 'logistics:verification',
  profile: 'logistics:profile',
  team: 'logistics:team',
  staff_org: 'logistics:team',
};

export function getPortalRoles(portalType: PortalType): PortalRoleMeta[] {
  return portalType === 'seller' ? SELLER_PORTAL_ROLES : LOGISTICS_PORTAL_ROLES;
}

export function getPortalRoleMeta(portalType: PortalType, roleId: string): PortalRoleMeta | undefined {
  return getPortalRoles(portalType).find((r) => r.id === roleId);
}

export function getPortalRolePermissions(portalType: PortalType, roleId: string): string[] {
  return getPortalRoleMeta(portalType, roleId)?.permissions || [];
}

export function getPortalPermissionLabel(portalType: PortalType, perm: string): string {
  if (portalType === 'seller') {
    return SELLER_PORTAL_PERMISSION_LABELS[perm as SellerPortalPermission] || perm;
  }
  return LOGISTICS_PORTAL_PERMISSION_LABELS[perm as LogisticsPortalPermission] || perm;
}

export function hasPortalPermission(
  permissions: string[] | undefined,
  required: string,
  isOwnerOrAdmin = false
): boolean {
  if (isOwnerOrAdmin) return true;
  if (!Array.isArray(permissions)) return false;
  return permissions.includes(required);
}

export function canAccessSellerTab(
  permissions: string[] | undefined,
  tab: string,
  isOwnerOrAdmin = false
): boolean {
  const req = SELLER_TAB_PERMISSIONS[tab];
  if (!req) return isOwnerOrAdmin;
  return hasPortalPermission(permissions, req, isOwnerOrAdmin);
}

export function canAccessLogisticsTab(
  permissions: string[] | undefined,
  tab: string,
  isOwnerOrAdmin = false
): boolean {
  const req = LOGISTICS_TAB_PERMISSIONS[tab];
  if (!req) return isOwnerOrAdmin;
  return hasPortalPermission(permissions, req, isOwnerOrAdmin);
}

export function resolveEffectivePortalRole(params: {
  portalType: PortalType;
  userUid?: string | null;
  ownerId?: string | null;
  isPlatformAdmin?: boolean;
  activeMembership?: PortalMembership | null;
}): {
  isOwnerOrAdmin: boolean;
  roleId: string;
  roleLabel: string;
  permissions: string[];
} {
  const allRoles = getPortalRoles(params.portalType);
  const ownerRole = allRoles[0];
  const isOwner = Boolean(params.userUid && params.ownerId && params.userUid === params.ownerId);
  if (isOwner || params.isPlatformAdmin) {
    return {
      isOwnerOrAdmin: true,
      roleId: params.isPlatformAdmin && !isOwner ? 'platform_admin' : ownerRole.id,
      roleLabel: params.isPlatformAdmin && !isOwner ? 'Platform Admin' : ownerRole.label,
      permissions: ownerRole.permissions,
    };
  }

  if (params.activeMembership && params.activeMembership.status === 'active') {
    const meta = getPortalRoleMeta(params.portalType, params.activeMembership.roleId);
    return {
      isOwnerOrAdmin: false,
      roleId: params.activeMembership.roleId,
      roleLabel: params.activeMembership.roleLabel || meta?.label || params.activeMembership.roleId,
      permissions:
        params.activeMembership.permissions && params.activeMembership.permissions.length > 0
          ? params.activeMembership.permissions
          : meta?.permissions || [],
    };
  }

  return {
    isOwnerOrAdmin: false,
    roleId: 'none',
    roleLabel: 'No Access',
    permissions: [],
  };
}
