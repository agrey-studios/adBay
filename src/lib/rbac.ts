import type { AdminRecord, RoleDefinition, UserProfile } from '../types/marketplace.ts';

export type SystemRole =
  | 'super_admin'
  | 'admin'
  | 'finance_manager'
  | 'marketplace_manager'
  | 'order_manager'
  | 'logistics_manager'
  | 'customer_support'
  | 'content_manager'
  | 'compliance_manager'
  | 'support_staff'
  | 'seller'
  | 'courier'
  | 'logistics'
  | 'customer';

export type RoleCategory = 'platform_admin' | 'seller' | 'logistics' | 'customer' | 'custom';

export interface ActiveRoleOption {
  id: string;
  label: string;
  category: RoleCategory;
  route: string;
  description: string;
}

export type AdminModuleKey =
  | 'overview'
  | 'users'
  | 'roles'
  | 'sellers'
  | 'stores'
  | 'logistics'
  | 'pickups'
  | 'products'
  | 'categories'
  | 'subcategories'
  | 'orders'
  | 'payments'
  | 'commissions'
  | 'payouts'
  | 'refunds'
  | 'promotions'
  | 'cms'
  | 'seo'
  | 'reports'
  | 'support'
  | 'audit'
  | 'database'
  | 'settings';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'delete'
  | 'approve'
  | 'manage'
  | 'export'
  | 'configure';

export type PermissionString = `${AdminModuleKey}:${PermissionAction}` | '*:*';

export interface AdminModuleMeta {
  key: AdminModuleKey;
  label: string;
  description: string;
  actions: PermissionAction[];
}

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'oumameshack@yahoo.com';

export const ADMIN_TIER_ROLE_IDS: readonly string[] = [
  'super_admin',
  'admin',
  'finance_manager',
  'marketplace_manager',
  'order_manager',
  'logistics_manager',
  'customer_support',
  'content_manager',
  'compliance_manager',
  'support_staff',
];

export const SYSTEM_PROTECTED_ROLE_IDS: readonly string[] = [
  ...ADMIN_TIER_ROLE_IDS,
  'seller',
  'courier',
  'logistics',
  'customer',
];

export const ADMIN_MODULE_CATALOG: AdminModuleMeta[] = [
  { key: 'overview', label: 'Overview', description: 'Platform KPIs, GMV, and quick stats', actions: ['view'] },
  { key: 'users', label: 'Users', description: 'View, create, edit, suspend, and assign roles', actions: ['view', 'create', 'edit', 'delete', 'manage'] },
  { key: 'roles', label: 'Roles & Permissions', description: 'Manage RBAC roles and permission matrices', actions: ['view', 'create', 'edit', 'delete', 'manage'] },
  { key: 'sellers', label: 'Vendors / Sellers', description: 'Review KYC, approve, reject, and suspend vendors', actions: ['view', 'edit', 'approve', 'delete'] },
  { key: 'stores', label: 'Stores', description: 'Manage storefronts, ownership, and suspension', actions: ['view', 'create', 'edit', 'approve', 'delete'] },
  { key: 'logistics', label: 'Logistics Partners', description: 'Add, approve, verify, and manage registered logistics companies', actions: ['view', 'create', 'edit', 'approve', 'manage'] },
  { key: 'pickups', label: 'Pickup Points & Rates', description: 'Configure official pick up stations and category shipping fees', actions: ['view', 'create', 'edit', 'delete', 'configure'] },
  { key: 'products', label: 'Products', description: 'Approve listings, handling tags, edit catalog, or suspend SKUs', actions: ['view', 'create', 'edit', 'approve', 'delete'] },
  { key: 'categories', label: 'Categories', description: 'Create, reorder, edit commission rates, delete', actions: ['view', 'create', 'edit', 'delete'] },
  { key: 'subcategories', label: 'Subcategories', description: 'Manage multi-level nested category trees', actions: ['view', 'create', 'edit', 'delete'] },
  { key: 'orders', label: 'Orders', description: 'Inspect suborders, assign couriers/logistics, update status', actions: ['view', 'edit', 'manage'] },
  { key: 'payments', label: 'Payments', description: 'Countercheck M-Pesa & Mastercard/Visa card verification records', actions: ['view', 'manage'] },
  { key: 'commissions', label: 'Commissions', description: '7% marketplace fee ledger and rate overrides', actions: ['view', 'configure', 'export'] },
  { key: 'payouts', label: 'Payouts', description: 'Approve or reject weekly seller settlements', actions: ['view', 'approve', 'manage'] },
  { key: 'refunds', label: 'Refunds', description: 'Process partial/full refunds and dispute holds', actions: ['view', 'approve', 'manage'] },
  { key: 'promotions', label: 'Promotions', description: 'Homepage banners and coupon campaigns', actions: ['view', 'create', 'edit', 'delete'] },
  { key: 'cms', label: 'Website CMS', description: 'Edit About, Terms, Privacy, FAQs, announcements', actions: ['view', 'create', 'edit', 'delete'] },
  { key: 'seo', label: 'SEO Settings', description: 'Configure meta titles, descriptions, and indexing', actions: ['view', 'configure'] },
  { key: 'reports', label: 'Reports', description: 'Export financial, order, and settlement CSVs', actions: ['view', 'export'] },
  { key: 'support', label: 'Support', description: 'Handle customer & seller tickets and moderation', actions: ['view', 'manage'] },
  { key: 'audit', label: 'Activity Log', description: 'Inspect immutable admin & security trails', actions: ['view'] },
  { key: 'database', label: 'Database Management', description: 'Inspect Firestore collections, exports, and permitted records', actions: ['view', 'edit', 'delete', 'export'] },
  { key: 'settings', label: 'Settings', description: 'Configure commission rate, delivery fees, settlement schedule', actions: ['view', 'configure'] },
];

export const SYSTEM_ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Administrator',
  finance_manager: 'Finance Manager',
  marketplace_manager: 'Marketplace Manager',
  order_manager: 'Order Manager',
  logistics_manager: 'Logistics Manager',
  customer_support: 'Customer Support',
  content_manager: 'Content Manager',
  compliance_manager: 'Compliance Manager',
  support_staff: 'Customer Support (Legacy)',
  seller: 'Vendor / Seller',
  courier: 'Courier / Rider',
  logistics: 'Logistics Partner',
  customer: 'Customer',
};

export function getRoleCategory(role: Pick<RoleDefinition, 'id' | 'isAdminTier' | 'isSystem'>): RoleCategory {
  if (role.isAdminTier || ADMIN_TIER_ROLE_IDS.includes(role.id)) return 'platform_admin';
  if (role.id === 'seller') return 'seller';
  if (role.id === 'logistics' || role.id === 'courier') return 'logistics';
  if (role.id === 'customer') return 'customer';
  return 'custom';
}

export const ROLE_CATEGORY_LABELS: Record<RoleCategory, string> = {
  platform_admin: 'Platform Admin',
  seller: 'Marketplace Sellers',
  logistics: 'Logistics & Couriers',
  customer: 'Customers',
  custom: 'Custom Roles',
};

export const DEFAULT_ROLE_DEFINITIONS: RoleDefinition[] = [
  // A. PLATFORM ADMINISTRATION (9 canonical roles + legacy support_staff alias)
  {
    id: 'super_admin',
    name: 'Super Admin',
    slug: 'super_admin',
    description: 'Unrestricted platform control including RBAC, staff escalation, system settings, and financial overrides.',
    isSystem: true,
    isAdminTier: true,
    permissions: ['*:*'],
  },
  {
    id: 'admin',
    name: 'Administrator',
    slug: 'admin',
    description: 'Full operational marketplace administration excluding Super Admin role escalation.',
    isSystem: true,
    isAdminTier: true,
    permissions: [
      'overview:view',
      'users:view',
      'users:edit',
      'roles:view',
      'sellers:view',
      'sellers:edit',
      'sellers:approve',
      'stores:view',
      'stores:edit',
      'stores:approve',
      'logistics:view',
      'logistics:create',
      'logistics:edit',
      'logistics:approve',
      'logistics:manage',
      'pickups:view',
      'pickups:create',
      'pickups:edit',
      'pickups:delete',
      'pickups:configure',
      'products:view',
      'products:create',
      'products:edit',
      'products:approve',
      'products:delete',
      'categories:view',
      'categories:create',
      'categories:edit',
      'categories:delete',
      'subcategories:view',
      'subcategories:create',
      'subcategories:edit',
      'subcategories:delete',
      'orders:view',
      'orders:edit',
      'orders:manage',
      'payments:view',
      'payments:manage',
      'commissions:view',
      'commissions:export',
      'payouts:view',
      'payouts:approve',
      'refunds:view',
      'refunds:approve',
      'refunds:manage',
      'promotions:view',
      'promotions:create',
      'promotions:edit',
      'promotions:delete',
      'cms:view',
      'cms:create',
      'cms:edit',
      'seo:view',
      'seo:configure',
      'reports:view',
      'reports:export',
      'support:view',
      'support:manage',
      'audit:view',
      'database:view',
      'settings:view',
    ],
  },
  {
    id: 'finance_manager',
    name: 'Finance Manager',
    slug: 'finance_manager',
    description: 'Manages M-Pesa/card payment verification, commissions, seller settlements, refunds, and financial reports.',
    isSystem: true,
    isAdminTier: true,
    permissions: [
      'overview:view',
      'orders:view',
      'payments:view',
      'payments:manage',
      'commissions:view',
      'commissions:configure',
      'commissions:export',
      'payouts:view',
      'payouts:approve',
      'payouts:manage',
      'refunds:view',
      'refunds:approve',
      'refunds:manage',
      'reports:view',
      'reports:export',
      'audit:view',
      'settings:view',
    ],
  },
  {
    id: 'marketplace_manager',
    name: 'Marketplace Manager',
    slug: 'marketplace_manager',
    description: 'Oversees vendors, storefronts, catalog approvals, category hierarchies, promotions, and marketplace KPIs.',
    isSystem: true,
    isAdminTier: true,
    permissions: [
      'overview:view',
      'sellers:view',
      'sellers:edit',
      'sellers:approve',
      'stores:view',
      'stores:create',
      'stores:edit',
      'stores:approve',
      'products:view',
      'products:create',
      'products:edit',
      'products:approve',
      'products:delete',
      'categories:view',
      'categories:create',
      'categories:edit',
      'categories:delete',
      'subcategories:view',
      'subcategories:create',
      'subcategories:edit',
      'subcategories:delete',
      'promotions:view',
      'promotions:create',
      'promotions:edit',
      'promotions:delete',
      'reports:view',
      'reports:export',
    ],
  },
  {
    id: 'order_manager',
    name: 'Order Manager',
    slug: 'order_manager',
    description: 'Coordinates customer orders, vendor suborders, fulfilment status updates, refunds, and order escalations.',
    isSystem: true,
    isAdminTier: true,
    permissions: [
      'overview:view',
      'orders:view',
      'orders:edit',
      'orders:manage',
      'payments:view',
      'refunds:view',
      'refunds:manage',
      'sellers:view',
      'stores:view',
      'logistics:view',
      'pickups:view',
      'support:view',
      'reports:view',
      'reports:export',
    ],
  },
  {
    id: 'logistics_manager',
    name: 'Logistics Manager',
    slug: 'logistics_manager',
    description: 'Manages logistics partners, pickup stations, delivery tariffs, shipment allocations, and tracking SLAs.',
    isSystem: true,
    isAdminTier: true,
    permissions: [
      'overview:view',
      'logistics:view',
      'logistics:create',
      'logistics:edit',
      'logistics:approve',
      'logistics:manage',
      'pickups:view',
      'pickups:create',
      'pickups:edit',
      'pickups:delete',
      'pickups:configure',
      'orders:view',
      'orders:edit',
      'orders:manage',
      'reports:view',
      'reports:export',
    ],
  },
  {
    id: 'customer_support',
    name: 'Customer Support',
    slug: 'customer_support',
    description: 'Customer care, order status assistance, ticket resolution, and dispute triage.',
    isSystem: true,
    isAdminTier: true,
    permissions: [
      'overview:view',
      'users:view',
      'sellers:view',
      'stores:view',
      'logistics:view',
      'pickups:view',
      'products:view',
      'orders:view',
      'orders:edit',
      'payments:view',
      'refunds:view',
      'refunds:manage',
      'support:view',
      'support:manage',
    ],
  },
  {
    id: 'content_manager',
    name: 'Content Manager',
    slug: 'content_manager',
    description: 'Manages homepage banners, promotions, CMS static pages, FAQs, announcements, and SEO metadata.',
    isSystem: true,
    isAdminTier: true,
    permissions: [
      'overview:view',
      'promotions:view',
      'promotions:create',
      'promotions:edit',
      'promotions:delete',
      'cms:view',
      'cms:create',
      'cms:edit',
      'cms:delete',
      'seo:view',
      'seo:configure',
      'categories:view',
      'products:view',
    ],
  },
  {
    id: 'compliance_manager',
    name: 'Compliance Manager',
    slug: 'compliance_manager',
    description: 'Audits KYC documentation, vendor/logistics verification, product compliance, suspensions, and activity logs.',
    isSystem: true,
    isAdminTier: true,
    permissions: [
      'overview:view',
      'users:view',
      'users:edit',
      'sellers:view',
      'sellers:edit',
      'sellers:approve',
      'stores:view',
      'stores:edit',
      'stores:approve',
      'logistics:view',
      'logistics:edit',
      'logistics:approve',
      'products:view',
      'products:approve',
      'support:view',
      'audit:view',
      'reports:view',
      'reports:export',
    ],
  },
  {
    id: 'support_staff',
    name: 'Support Staff (Legacy)',
    slug: 'support_staff',
    description: 'Legacy alias for Customer Support accounts covering tickets, orders, and dispute triage.',
    isSystem: true,
    isAdminTier: true,
    permissions: [
      'overview:view',
      'users:view',
      'sellers:view',
      'stores:view',
      'logistics:view',
      'pickups:view',
      'products:view',
      'orders:view',
      'orders:edit',
      'payments:view',
      'refunds:view',
      'refunds:manage',
      'support:view',
      'support:manage',
    ],
  },

  // B. MARKETPLACE SELLERS
  {
    id: 'seller',
    name: 'Vendor / Seller',
    slug: 'seller',
    description: 'Manage own store, products, inventory, fulfilment, staff permissions, and earnings.',
    isSystem: true,
    isAdminTier: false,
    permissions: [],
  },

  // C. LOGISTICS
  {
    id: 'logistics',
    name: 'Logistics Partner',
    slug: 'logistics',
    description: 'Manage logistics company, dispatches, hubs, pickup stations, delivery tariffs, and fleet staff.',
    isSystem: true,
    isAdminTier: false,
    permissions: [],
  },
  {
    id: 'courier',
    name: 'Courier / Rider',
    slug: 'courier',
    description: 'Accept assigned delivery jobs, capture proof of delivery, and track rider earnings.',
    isSystem: true,
    isAdminTier: false,
    permissions: [],
  },

  // D. CUSTOMERS
  {
    id: 'customer',
    name: 'Customer',
    slug: 'customer',
    description: 'Browse products, place orders, track deliveries, manage wishlist, and request returns or refunds.',
    isSystem: true,
    isAdminTier: false,
    permissions: [],
  },
];

export function isProtectedSuperAdminEmail(email?: string | null): boolean {
  return (email || '').trim().toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL;
}

export function getUserRolesList(userProfile?: Pick<UserProfile, 'role' | 'roles'> | null): string[] {
  if (!userProfile) return [];
  const set = new Set<string>();
  if (userProfile.role) set.add(userProfile.role);
  if (Array.isArray(userProfile.roles)) {
    for (const r of userProfile.roles) {
      if (r && typeof r === 'string') set.add(r);
    }
  }
  return Array.from(set);
}

export function isSuperAdminUser(
  userProfile?: Pick<UserProfile, 'email' | 'role' | 'roles' | 'status'> | null,
  adminRecord?: AdminRecord | null
): boolean {
  if (!userProfile && !adminRecord) return false;
  if (userProfile?.status === 'suspended' && !isProtectedSuperAdminEmail(userProfile.email)) {
    return false;
  }
  if (isProtectedSuperAdminEmail(userProfile?.email) || isProtectedSuperAdminEmail(adminRecord?.email)) {
    return true;
  }
  if (adminRecord?.isSuperAdmin && adminRecord.status !== 'suspended') {
    return true;
  }
  return getUserRolesList(userProfile).includes('super_admin');
}

export function resolveEffectivePermissions(
  userProfile?: UserProfile | null,
  adminRecord?: AdminRecord | null,
  roleDefs: RoleDefinition[] = DEFAULT_ROLE_DEFINITIONS
): string[] {
  if (!userProfile && !adminRecord) return [];
  if (userProfile?.status === 'suspended' || adminRecord?.status === 'suspended') {
    if (!isProtectedSuperAdminEmail(userProfile?.email)) {
      return [];
    }
  }
  if (isSuperAdminUser(userProfile, adminRecord)) {
    return ['*:*'];
  }

  const permSet = new Set<string>();
  const roleMap = new Map<string, RoleDefinition>();
  for (const def of DEFAULT_ROLE_DEFINITIONS) roleMap.set(def.id, def);
  for (const def of roleDefs) roleMap.set(def.id, def);

  const roles = getUserRolesList(userProfile);
  for (const roleKey of roles) {
    const def = roleMap.get(roleKey);
    if (def?.permissions) {
      for (const p of def.permissions) permSet.add(p);
    }
  }

  if (Array.isArray(adminRecord?.permissions)) {
    for (const p of adminRecord.permissions) permSet.add(p);
  }
  if (Array.isArray(userProfile?.customPermissions)) {
    for (const p of userProfile.customPermissions) permSet.add(p);
  }
  if (Array.isArray(userProfile?.revokedPermissions)) {
    for (const p of userProfile.revokedPermissions) permSet.delete(p);
  }

  return Array.from(permSet);
}

export function hasModulePermission(
  effectivePerms: string[],
  superAdmin: boolean,
  module: AdminModuleKey,
  action?: PermissionAction
): boolean {
  if (superAdmin || effectivePerms.includes('*:*')) return true;
  if (action) {
    if (effectivePerms.includes(`${module}:${action}`)) return true;
    if (action !== 'view' && effectivePerms.includes(`${module}:manage`)) return true;
    return false;
  }
  return effectivePerms.some((p) => p.startsWith(`${module}:`));
}

export function isAdminTierAccount(
  userProfile?: UserProfile | null,
  adminRecord?: AdminRecord | null,
  roleDefs: RoleDefinition[] = DEFAULT_ROLE_DEFINITIONS
): boolean {
  if (isSuperAdminUser(userProfile, adminRecord)) return true;
  if (userProfile?.status === 'suspended' || adminRecord?.status === 'suspended') return false;
  const roles = getUserRolesList(userProfile);
  if (roles.some((r) => ADMIN_TIER_ROLE_IDS.includes(r))) return true;
  const customAdminRoleIds = new Set(roleDefs.filter((r) => r.isAdminTier).map((r) => r.id));
  if (roles.some((r) => customAdminRoleIds.has(r))) return true;
  return Boolean(adminRecord && (adminRecord.permissions?.length ?? 0) > 0);
}

export function canActorAssignRole(actorIsSuperAdmin: boolean, targetRole: string): boolean {
  if (actorIsSuperAdmin) return true;
  return targetRole !== 'super_admin' && targetRole !== 'admin';
}

export function canActorModifyTarget(params: {
  actorUid: string;
  actorIsSuperAdmin: boolean;
  targetUser: Pick<UserProfile, 'uid' | 'email' | 'role' | 'roles'>;
  nextRoles?: string[];
  nextStatus?: 'active' | 'suspended';
  nextCustomPermissions?: string[];
  allUsers?: UserProfile[];
}): { allowed: boolean; reason?: string } {
  const {
    actorUid,
    actorIsSuperAdmin,
    targetUser,
    nextRoles,
    nextStatus,
    nextCustomPermissions,
    allUsers = [],
  } = params;
  const targetIsBootstrapped = isProtectedSuperAdminEmail(targetUser.email);
  const targetIsSuper = targetIsBootstrapped || getUserRolesList(targetUser).includes('super_admin');

  if (targetIsBootstrapped && nextStatus === 'suspended') {
    return { allowed: false, reason: 'The primary Super Admin account cannot be suspended.' };
  }
  if (targetIsBootstrapped && nextRoles && !nextRoles.includes('super_admin')) {
    return { allowed: false, reason: 'Super Admin privilege cannot be removed from the primary Super Admin account.' };
  }
  if (targetIsSuper && !actorIsSuperAdmin) {
    return { allowed: false, reason: 'Only a Super Admin can modify another Super Admin account.' };
  }

  const willLoseSuper =
    targetIsSuper &&
    ((nextRoles && !nextRoles.includes('super_admin')) || nextStatus === 'suspended');
  if (willLoseSuper) {
    const activeSuperAdmins = allUsers.filter(
      (u) =>
        u.status !== 'suspended' &&
        (isProtectedSuperAdminEmail(u.email) || getUserRolesList(u).includes('super_admin'))
    );
    if (activeSuperAdmins.length <= 1) {
      return { allowed: false, reason: 'At least one active Super Admin must remain on the platform.' };
    }
  }

  if (!actorIsSuperAdmin) {
    if (nextCustomPermissions && nextCustomPermissions.includes('*:*')) {
      return { allowed: false, reason: 'Only a Super Admin can grant unrestricted wildcard permissions.' };
    }
    if (nextRoles) {
      if (nextRoles.includes('super_admin')) {
        return { allowed: false, reason: 'Only a Super Admin can assign the Super Admin role.' };
      }
      if (targetUser.uid === actorUid && nextRoles.includes('admin')) {
        return { allowed: false, reason: 'You cannot promote yourself to Administrator.' };
      }
    }
  }

  return { allowed: true };
}

export function resolveAvailableRoleOptions(params: {
  isAuthenticated: boolean;
  isSuspended: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  userRoleLabel?: string;
  hasSellerAccess: boolean;
  hasLogisticsAccess: boolean;
  hasCourierAccess: boolean;
  hasStationAccess: boolean;
}): ActiveRoleOption[] {
  if (!params.isAuthenticated || params.isSuspended) return [];

  const options: ActiveRoleOption[] = [
    {
      id: 'customer',
      label: 'Customer Account',
      category: 'customer',
      route: '/account',
      description: 'Orders, wishlist, addresses, tracking & returns',
    },
  ];

  if (params.hasSellerAccess) {
    options.push({
      id: 'seller',
      label: 'Vendor Dashboard',
      category: 'seller',
      route: '/seller',
      description: 'Store products, inventory, orders, staff & payouts',
    });
  }

  if (params.hasLogisticsAccess) {
    options.push({
      id: 'logistics',
      label: 'Logistics Dashboard',
      category: 'logistics',
      route: '/logistics',
      description: 'Shipments, dispatch, fleet, tracking & rates',
    });
  }

  if (params.hasCourierAccess) {
    options.push({
      id: 'courier',
      label: 'Courier Dashboard',
      category: 'logistics',
      route: '/courier',
      description: 'Assigned deliveries, proof of delivery & earnings',
    });
  }

  if (params.hasStationAccess) {
    options.push({
      id: 'station',
      label: 'Pickup Station Desk',
      category: 'logistics',
      route: '/station',
      description: 'Parcel receiving, bins & buyer OTP collection',
    });
  }

  if (params.isAdmin) {
    options.push({
      id: 'admin',
      label: params.isSuperAdmin ? 'Super Admin Console' : params.userRoleLabel || 'Admin Console',
      category: 'platform_admin',
      route: '/admin',
      description: 'Platform overview, RBAC, finance, vendors & settings',
    });
  }

  return options;
}
