import type {
  LogisticsCompany,
  LogisticsStaff,
  OrgPermission,
  OrgStaffRole,
  PartnerOrgType,
  PickupStation,
  PickupStationStaff,
} from '../types/logistics';

export interface OrgRoleDefinition {
  id: OrgStaffRole;
  label: string;
  description: string;
  permissions: OrgPermission[];
}

export const ORG_PERMISSION_LABELS: Record<OrgPermission, string> = {
  'org:overview': 'Dashboard Overview',
  'org:shipments': 'Manage Shipments',
  'org:dispatch': 'Dispatch & Allocation',
  'org:branches': 'Branches Management',
  'org:hubs': 'Sorting Hubs & Transfers',
  'org:staff': 'Staff & Role Access',
  'org:drivers': 'Drivers & Riders',
  'org:vehicles': 'Fleet & Vehicles',
  'org:service_areas': 'Service Areas & Zones',
  'org:rates': 'Delivery Rate Cards',
  'org:gps': 'Live GPS Tracking',
  'org:settlements': 'Financial Settlements',
  'org:reports': 'Analytics & Reports',
  'org:settings': 'Organisation Settings',
  'station:receiving': 'Station Parcel Receiving',
  'station:inventory': 'Storage Bins & Inventory',
  'station:collection': 'Buyer Collection & OTP',
  'driver:tasks': 'Pickup & Delivery Tasks',
  'driver:scan': 'QR & Barcode Scanning',
  'driver:earnings': 'Courier Payouts & Ledger',
};

export const ORG_STAFF_ROLES: OrgRoleDefinition[] = [
  {
    id: 'org_admin',
    label: 'Logistics Partner Admin',
    description: 'Master partner admin with full access across shipments, dispatch, hubs, staff, fleet, rates, and settlements.',
    permissions: [
      'org:overview',
      'org:shipments',
      'org:dispatch',
      'org:branches',
      'org:hubs',
      'org:staff',
      'org:drivers',
      'org:vehicles',
      'org:service_areas',
      'org:rates',
      'org:gps',
      'org:settlements',
      'org:reports',
      'org:settings',
      'station:receiving',
      'station:inventory',
      'station:collection',
      'driver:tasks',
      'driver:scan',
      'driver:earnings',
    ],
  },
  {
    id: 'operations_manager',
    label: 'Dispatch Manager',
    description: 'Controls daily dispatch, shipment routing, hubs, branches, vehicles, drivers, and live SLA monitoring.',
    permissions: [
      'org:overview',
      'org:shipments',
      'org:dispatch',
      'org:branches',
      'org:hubs',
      'org:drivers',
      'org:vehicles',
      'org:service_areas',
      'org:rates',
      'org:gps',
      'org:reports',
      'station:receiving',
      'station:inventory',
    ],
  },
  {
    id: 'branch_manager',
    label: 'Branch Manager',
    description: 'Leads regional branch dispatches, driver assignments, local sorting, and station supervision.',
    permissions: [
      'org:overview',
      'org:shipments',
      'org:dispatch',
      'org:branches',
      'org:hubs',
      'org:drivers',
      'org:vehicles',
      'org:gps',
      'org:reports',
      'station:receiving',
      'station:inventory',
      'station:collection',
    ],
  },
  {
    id: 'dispatch_officer',
    label: 'Dispatcher',
    description: 'Allocates shipments to drivers/couriers, monitors handoffs, resolves routing exceptions, and tracks GPS.',
    permissions: [
      'org:overview',
      'org:shipments',
      'org:dispatch',
      'org:hubs',
      'org:drivers',
      'org:vehicles',
      'org:gps',
    ],
  },
  {
    id: 'warehouse_officer',
    label: 'Warehouse Officer',
    description: 'Manages sorting hubs, incoming parcel intake, storage racks/bins, hub transfers, and warehouse inventory.',
    permissions: [
      'org:overview',
      'org:shipments',
      'org:hubs',
      'station:receiving',
      'station:inventory',
      'driver:scan',
    ],
  },
  {
    id: 'fleet_manager',
    label: 'Fleet Manager',
    description: 'Manages delivery vehicles, capacity limits, insurance renewals, driver rosters, and route telemetry.',
    permissions: [
      'org:overview',
      'org:drivers',
      'org:vehicles',
      'org:service_areas',
      'org:gps',
      'org:reports',
    ],
  },
  {
    id: 'driver_rider',
    label: 'Courier / Rider',
    description: 'Accepts assigned legs, scans barcodes/QR codes on pickup and delivery, uploads proof, and logs GPS pings.',
    permissions: [
      'org:overview',
      'driver:tasks',
      'driver:scan',
      'driver:earnings',
      'org:gps',
    ],
  },
  {
    id: 'finance_officer',
    label: 'Finance Officer',
    description: 'Reviews shipment delivery fees, station commissions, taxes, rate cards, and partner settlements.',
    permissions: [
      'org:overview',
      'org:rates',
      'org:settlements',
      'org:reports',
      'driver:earnings',
    ],
  },
  {
    id: 'station_manager',
    label: 'Station Manager',
    description: 'Runs pickup station intake, storage racks/bins, custody scans, expired returns, buyer OTP handoff, and station clerks.',
    permissions: [
      'org:overview',
      'org:shipments',
      'org:staff',
      'station:receiving',
      'station:inventory',
      'station:collection',
      'org:settlements',
      'org:reports',
    ],
  },
  {
    id: 'station_clerk',
    label: 'Station Clerk',
    description: 'Scans arriving parcels into racks/bins and verifies buyer collection OTP or QR before parcel release.',
    permissions: [
      'org:overview',
      'station:receiving',
      'station:inventory',
      'station:collection',
    ],
  },
];

export const ORG_TYPE_LABELS: Record<PartnerOrgType, string> = {
  adbay_internal: 'Bonlee Central Logistics',
  logistics_company: 'Logistics Company',
  courier_company: 'Courier Company',
  independent_courier: 'Independent Courier',
  pickup_station_operator: 'Pickup Station Operator',
};

export function getOrgRoleMeta(roleId: string): OrgRoleDefinition | undefined {
  return ORG_STAFF_ROLES.find((r) => r.id === roleId);
}

export function getOrgRolePermissions(roleId: OrgStaffRole): OrgPermission[] {
  return getOrgRoleMeta(roleId)?.permissions || [];
}

export function hasOrgPermission(
  permissions: string[] | undefined,
  required: OrgPermission,
  isMasterOrPlatformAdmin = false
): boolean {
  if (isMasterOrPlatformAdmin) return true;
  if (!Array.isArray(permissions)) return false;
  return permissions.includes(required);
}

export function canAccessCompanyWorkspace(params: {
  userUid?: string | null;
  companyId?: string | null;
  company?: Pick<LogisticsCompany, 'id' | 'ownerUid' | 'staffUids'> | null;
  staffRecord?: LogisticsStaff | null;
  isPlatformAdmin?: boolean;
}): boolean {
  if (params.isPlatformAdmin) return true;
  if (!params.userUid || !params.companyId) return false;
  if (params.company && params.company.ownerUid === params.userUid) return true;
  if (params.staffRecord) {
    return params.staffRecord.status === 'active' && params.staffRecord.companyId === params.companyId;
  }
  if (params.company && Array.isArray(params.company.staffUids)) {
    return params.company.staffUids.includes(params.userUid);
  }
  return false;
}

export function canOperateStation(params: {
  userUid?: string | null;
  station?: Pick<PickupStation, 'id' | 'ownerUid' | 'companyId' | 'staffUids' | 'managerUid'> | null;
  stationStaff?: PickupStationStaff | null;
  isPlatformAdmin?: boolean;
}): boolean {
  if (params.isPlatformAdmin) return true;
  if (!params.userUid || !params.station) return false;
  if (params.station.ownerUid === params.userUid || params.station.managerUid === params.userUid) return true;
  if (params.stationStaff) {
    return params.stationStaff.status === 'active' && params.stationStaff.stationId === params.station.id;
  }
  if (Array.isArray(params.station.staffUids) && params.station.staffUids.includes(params.userUid)) {
    return true;
  }
  return false;
}

export function resolveCompanyEffectiveRole(params: {
  userUid?: string | null;
  companyOwnerUid?: string | null;
  isPlatformAdmin?: boolean;
  staffRecord?: Pick<LogisticsStaff, 'roleId' | 'roleLabel' | 'permissions' | 'status' | 'companyId'> | null;
}): {
  isMasterOrPlatformAdmin: boolean;
  roleId: OrgStaffRole | 'platform_admin' | 'none';
  roleLabel: string;
  permissions: OrgPermission[];
} {
  if (params.isPlatformAdmin) {
    return {
      isMasterOrPlatformAdmin: true,
      roleId: 'platform_admin',
      roleLabel: 'Bonlee Platform Admin',
      permissions: ORG_STAFF_ROLES[0].permissions,
    };
  }
  if (params.userUid && params.companyOwnerUid && params.userUid === params.companyOwnerUid) {
    return {
      isMasterOrPlatformAdmin: true,
      roleId: 'org_admin',
      roleLabel: ORG_STAFF_ROLES[0].label,
      permissions: ORG_STAFF_ROLES[0].permissions,
    };
  }
  if (params.staffRecord && params.staffRecord.status === 'active') {
    const meta = getOrgRoleMeta(params.staffRecord.roleId);
    return {
      isMasterOrPlatformAdmin: params.staffRecord.roleId === 'org_admin',
      roleId: params.staffRecord.roleId,
      roleLabel: params.staffRecord.roleLabel || meta?.label || params.staffRecord.roleId,
      permissions:
        params.staffRecord.permissions?.length > 0
          ? params.staffRecord.permissions
          : meta?.permissions || [],
    };
  }
  return {
    isMasterOrPlatformAdmin: false,
    roleId: 'none',
    roleLabel: 'No Access',
    permissions: [],
  };
}
