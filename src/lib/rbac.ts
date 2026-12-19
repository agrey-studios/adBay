import type { AdminRecord, RoleDefinition, UserProfile } from '../types/marketplace.ts';

export type SystemRole =
  | 'super_admin'
  | 'admin'
  | 'seller'
  | 'customer'
  | 'support_staff'
  | 'courier'
  | 'logistics';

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

export const ADMIN_MODULE_CATALOG: AdminModuleMeta[] = [
  { key: 'overview', label: 'Overview', description: 'Platform KPIs, GMV, and quick stats', actions: ['view'] },
  { key: 'users', label: 'Users', description: 'View, create, edit, suspend, and assign roles', actions: ['view', 'create', 'edit', 'delete', 'manage'] },
  { key: 'roles', label: 'Roles & Permissions', description: 'Manage RBAC roles and permission matrices', actions: ['view', 'create', 'edit', 'delete', 'manage'] },
  { key: 'sellers', label: 'Sellers', description: 'Review KYC, approve, reject, and suspend sellers', actions: ['view', 'edit', 'approve', 'delete'] },
  { key: 'stores', label: 'Stores', description: 'Manage storefronts, ownership, and suspension', actions: ['view', 'create', 'edit', 'approve', 'delete'] },
  { key: 'logistics', label: 'Logistics Partners', description: 'Add, approve, verify, and manage registered logistics companies', actions: ['view', 'create', 'edit', 'approve', 'manage'] },
  { key: 'pickups', label: 'Pickup Points & Rates', description: 'Configure official pick up stations and category shipping fees', actions: ['view', 'create', 'edit', 'delete', 'configure'] },
  { key: 'products', label: 'Products', description: 'Approve listings, handling tags, edit catalog, or suspend SKUs', actions: ['view', 'create', 'edit', 'approve', 'delete'] },
  { key: 'categories', label: 'Categories', description: 'Create, reorder, edit commission rates, delete', actions: ['view', 'create', 'edit', 'delete'] },
  { key: 'subcategories', label: 'Subcategories', description: 'Manage multi-level nested category trees', actions: ['view', 'create', 'edit', 'delete'] },
  { key: 'orders', label: 'Orders', description: 'Inspect suborders, assign couriers/logistics, update status', actions: ['view', 'edit', 'manage'] },
  { key: 'payments', label: 'Payments', description: 'Countercheck M-Pesa & Mastercard/Visa card verification records', actions: ['view', 'manage'] },
  { key: 'commissions', label: 'Commissions', description: '7% marketplace fee ledger and rate overrides', actions: ['view', 'configure', 'export'] },
  { key: 'payouts', label: 'Payouts', description: 'Approve or reject Monday weekly seller settlements', actions: ['view', 'approve', 'manage'] },
  { key: 'refunds', label: 'Refunds', description: 'Process partial/full refunds and dispute holds', actions: ['view', 'approve', 'manage'] },
  { key: 'promotions', label: 'Promotions', description: 'Homepage banners and coupon campaigns', actions: ['view', 'create', 'edit', 'delete'] },
  { key: 'cms', label: 'Website CMS', description: 'Edit About, Terms, Privacy, FAQs, announcements', actions: ['view', 'create', 'edit', 'delete'] },
  { key: 'seo', label: 'SEO Settings', description: 'Configure meta titles, descriptions, and indexing', actions: ['view', 'configure'] },
  { key: 'reports', label: 'Reports', description: 'Export financial, order, and settlement CSVs', actions: ['view', 'export'] },
  { key: 'support', label: 'Support', description: 'Handle customer & seller tickets and moderation', actions: ['view', 'manage'] },
  { key: 'audit', label: 'Activity Log', description: 'Inspect immutable admin & security trails', actions: ['view'] },
  { key: 'database', label: 'Database Management', description: 'Inspect Firestore collections, exports, and permitted records', actions: ['view', 'edit', 'delete', 'export'] },
  { key: 'settings', label: 'Settings', description: 'Configure 7% rate, delivery fees, settlement schedule', actions: ['view', 'configure'] },
];

export const SYSTEM_ROLE_LABELS: Record<string, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  support_staff: 'Support Staff',
  seller: 'Seller',
  courier: 'Courier',
  logistics: 'Logistics Partner',
  customer: 'Customer',
};

export const DEFAULT_ROLE_DEFINITIONS: RoleDefinition[] = [
  {
    id: 'super_admin',
    name: 'Super Admin',
    slug: 'super_admin',
    description: 'Unrestricted platform control including RBAC, system settings, and financial overrides.',
    isSystem: true,
    isAdminTier: true,
    permissions: ['*:*'],
  },
  {
    id: 'admin',
    name: 'Administrator',
    slug: 'admin',
    description: 'Full operational marketplace administration excluding Super Admin role management.',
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
    id: 'support_staff',
    name: 'Support Staff',
    slug: 'support_staff',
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
    id: 'seller',
    name: 'Seller',
    slug: 'seller',
    description: 'Manage own store, products, inventory, fulfilment, and seller earnings.',
    isSystem: true,
    isAdminTier: false,
    permissions: [],
  },
  {
    id: 'courier',
    name: 'Courier',
    slug: 'courier',
    description: 'Accept delivery jobs and update shipment statuses.',
    isSystem: true,
    isAdminTier: false,
    permissions: [],
  },
  {
    id: 'logistics',
    name: 'Logistics Partner',
    slug: 'logistics',
    description: 'Manage category shipping rates, pickup station rates, and assigned deliveries.',
    isSystem: true,
    isAdminTier: false,
    permissions: [],
  },
  {
    id: 'customer',
    name: 'Customer',
    slug: 'customer',
    description: 'Browse products, place orders, track deliveries, and request refunds.',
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
  if (roles.some((r) => ['super_admin', 'admin', 'support_staff'].includes(r))) return true;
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
  allUsers?: UserProfile[];
}): { allowed: boolean; reason?: string } {
  const { actorUid, actorIsSuperAdmin, targetUser, nextRoles, nextStatus, allUsers = [] } = params;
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

  // Prevent removing or suspending the last active Super Admin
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

  if (!actorIsSuperAdmin && nextRoles) {
    if (nextRoles.includes('super_admin') || (targetUser.uid === actorUid && nextRoles.includes('admin'))) {
      return { allowed: false, reason: 'You do not have permission to assign elevated administrative roles.' };
    }
  }

  return { allowed: true };
}
