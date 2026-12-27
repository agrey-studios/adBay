import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  type DocumentData,
  type DocumentReference,
  serverTimestamp,
  setDoc,
  type Transaction,
  updateDoc,
  where,
  type WithFieldValue,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import {
  buildCode128Payload,
  buildQrPayload,
  buildShipmentRoutePlan,
  calculateChargeableWeightKg,
  canTransitionShipmentStatus,
  computeSeparatedFinancialSplit,
  generateParcelCode,
  generateTrackingNumber,
  mapMethodCodeToFulfilmentMode,
  parseDimensionsCm,
  scoreAndSelectLogisticsCompany,
} from '../lib/logisticsEngine';
import { getOrgRolePermissions } from '../lib/logisticsRbac';
import type { HandlingTag, VehicleKind } from '../types/marketplace';
import type {
  Courier,
  CourierDocument,
  DeliveryException,
  DeliveryMethodCode,
  DeliveryMethodConfig,
  DeliveryRate,
  DeliverySpeedTier,
  DeliveryVerification,
  DeliveryZone,
  GpsTrackingRecord,
  LogisticsBranch,
  LogisticsCompany,
  LogisticsExceptionType,
  LogisticsNotification,
  LogisticsStaff,
  LogisticsTransaction,
  OfflineScanQueueItem,
  OrchestrationMode,
  Parcel,
  ParcelCustodyEvent,
  PartnerApplication,
  PartnerApplicationCategory,
  PartnerOrgType,
  PartnerStatus,
  PickupStation,
  PickupStationStaff,
  ProofOfDelivery,
  Shipment,
  ShipmentAssignment,
  ShipmentItem,
  ShipmentLifecycleStatus,
  TrackingEvent,
  TrackingEventType,
  VerificationDocType,
} from '../types/logistics';
import {
  DEFAULT_ADBAY_COMPANY,
  DEFAULT_ADBAY_COMPANY_ID,
  DEFAULT_DELIVERY_RATES,
  DEFAULT_DELIVERY_ZONES,
  DEFAULT_LOGISTICS_BRANCHES,
  KENYA_COUNTIES,
} from '../data/kenyaLocations';

const OFFLINE_SCAN_QUEUE_KEY = 'adbay_offline_scan_queue_v2';

function cleanIdPart(v: string): string {
  return v.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || 'item';
}

function makeSlug(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 80) || `partner-${Date.now().toString(36)}`
  );
}

// ---------------------------------------------------------------------------
// 1. Partner Registration & Admin Approval Workflows
// ---------------------------------------------------------------------------
export interface PartnerRegistrationInput {
  applicantUid: string;
  applicantEmail: string;
  applicantName: string;
  orgType: Exclude<PartnerOrgType, 'adbay_internal'>;
  companyName: string;
  registrationNumber?: string;
  taxPin?: string;
  businessAddress: string;
  county: string;
  town: string;
  phone: string;
  description?: string;
  capacityParcelsPerDay?: number;
  deliveryCapabilities?: DeliveryMethodCode[];
  serviceCounties?: string[];
  serviceTowns?: string[];
  fleetSummary?: string;
  vehicleType?: VehicleKind;
  vehiclePlate?: string;
  licenseNumber?: string;
  nationalIdLast4?: string;
  insuranceRef?: string;
  stationFeeKES?: number;
  storageRacksCount?: number;
  operatingHours?: string;
  lat?: number;
  lng?: number;
  settlementMethod?: 'mpesa' | 'bank';
  settlementAccountMasked?: string;
  documents?: Array<{ docType: VerificationDocType; label: string; fileUrl: string }>;
}

export async function registerPartnerApplication(
  input: PartnerRegistrationInput
): Promise<{ entityId: string; collectionName: 'logistics_companies' | 'couriers' | 'pickup_stations' }> {
  const batch = writeBatch(db);
  const nowId = `${cleanIdPart(input.applicantUid).slice(0, 16)}_${Date.now().toString(36)}`;
  let entityId = nowId;
  let collectionName: 'logistics_companies' | 'couriers' | 'pickup_stations' = 'logistics_companies';

  if (input.orgType === 'logistics_company' || input.orgType === 'courier_company') {
    entityId = `cmp_${nowId}`;
    collectionName = 'logistics_companies';
    batch.set(doc(db, 'logistics_companies', entityId), {
      ownerUid: input.applicantUid,
      companyType: input.orgType === 'courier_company' ? 'courier_company' : 'logistics_company',
      companyName: input.companyName.trim().slice(0, 140),
      slug: makeSlug(input.companyName),
      registrationNumber: (input.registrationNumber || 'PENDING-REG').trim().slice(0, 60),
      ...(input.taxPin ? { taxPin: input.taxPin.trim().slice(0, 40) } : {}),
      businessAddress: input.businessAddress.trim().slice(0, 240),
      county: input.county,
      town: input.town.trim().slice(0, 80),
      contactName: input.applicantName.trim().slice(0, 120),
      email: input.applicantEmail.trim().toLowerCase(),
      phone: input.phone.trim().slice(0, 30),
      description: (input.description || 'Verified Kenyan logistics & parcel partner.').trim().slice(0, 500),
      capacityParcelsPerDay: Math.max(10, Number(input.capacityParcelsPerDay) || 200),
      deliveryCapabilities:
        input.deliveryCapabilities && input.deliveryCapabilities.length > 0
          ? input.deliveryCapabilities
          : (['home_delivery', 'office_delivery'] as DeliveryMethodCode[]),
      serviceCounties:
        input.serviceCounties && input.serviceCounties.length > 0 ? input.serviceCounties : [input.county],
      serviceTowns:
        input.serviceTowns && input.serviceTowns.length > 0 ? input.serviceTowns : [input.town || 'All Towns'],
      ...(input.fleetSummary ? { fleetSummary: input.fleetSummary.trim().slice(0, 240) } : {}),
      ...(input.licenseNumber ? { licenseRef: input.licenseNumber.trim().slice(0, 80) } : {}),
      ...(input.insuranceRef ? { insuranceRef: input.insuranceRef.trim().slice(0, 80) } : {}),
      settlementMethod: input.settlementMethod || 'mpesa',
      settlementAccountMasked: (input.settlementAccountMasked || input.phone).trim().slice(0, 60),
      status: 'pending' as PartnerStatus,
      verified: false,
      isOfficial: false,
      successRatePercent: 100,
      avgDeliveryHours: 24,
      completedShipmentsCount: 0,
      activeShipmentsCount: 0,
      staffUids: [input.applicantUid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<LogisticsCompany, 'id'>);

    const staffId = `stf_${entityId}_${cleanIdPart(input.applicantUid).slice(0, 16)}`;
    batch.set(doc(db, 'logistics_staff', staffId), {
      companyId: entityId,
      companyName: input.companyName.trim().slice(0, 140),
      companyType: input.orgType === 'courier_company' ? 'courier_company' : 'logistics_company',
      ownerUid: input.applicantUid,
      memberEmail: input.applicantEmail.trim().toLowerCase(),
      memberName: input.applicantName.trim().slice(0, 120),
      memberUid: input.applicantUid,
      roleId: 'org_admin',
      roleLabel: 'Organisation Administrator',
      permissions: getOrgRolePermissions('org_admin'),
      status: 'active',
      invitedByUid: input.applicantUid,
      invitedByName: input.applicantName.trim().slice(0, 120),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<LogisticsStaff, 'id'>);
  } else if (input.orgType === 'independent_courier') {
    entityId = cleanIdPart(input.applicantUid);
    collectionName = 'couriers';
    batch.set(doc(db, 'couriers', entityId), {
      userId: input.applicantUid,
      companyId: null,
      companyName: 'Independent Bonlee Rider',
      courierType: 'independent',
      fullName: input.applicantName.trim().slice(0, 120),
      phone: input.phone.trim().slice(0, 30),
      ...(input.nationalIdLast4 ? { nationalIdLast4: input.nationalIdLast4.slice(-4) } : {}),
      ...(input.licenseNumber ? { licenseNumber: input.licenseNumber.trim().slice(0, 60) } : {}),
      vehicleType: input.vehicleType || 'boda',
      ...(input.vehiclePlate ? { vehiclePlate: input.vehiclePlate.trim().toUpperCase().slice(0, 24) } : {}),
      homeCounty: input.county,
      homeTown: input.town.trim().slice(0, 80),
      online: false,
      availability: 'offline',
      status: 'pending' as PartnerStatus,
      completedJobsCount: 0,
      ratingAvg: 5,
      staffUids: [input.applicantUid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<Courier, 'id'>);
  } else {
    entityId = `stn_${nowId}`;
    collectionName = 'pickup_stations';
    const feeKES = Math.max(0, Math.round(Number(input.stationFeeKES) || 0));
    batch.set(doc(db, 'pickup_stations', entityId), {
      companyId: null,
      companyName: input.companyName.trim().slice(0, 140),
      ownerUid: input.applicantUid,
      isIndependent: true,
      name: input.companyName.trim().slice(0, 140),
      stationCode: `STN-${Date.now().toString(36).toUpperCase().slice(-5)}`,
      county: input.county,
      town: input.town.trim().slice(0, 80),
      areaNote: input.businessAddress.trim().slice(0, 180),
      address: input.businessAddress.trim().slice(0, 240),
      lat: typeof input.lat === 'number' && Number.isFinite(input.lat) ? input.lat : 0,
      lng: typeof input.lng === 'number' && Number.isFinite(input.lng) ? input.lng : 0,
      operatingHours: (input.operatingHours || 'Mon–Sat 8:00 AM – 6:30 PM').slice(0, 120),
      feeKES,
      handlingFeeKES: 0,
      capacityParcels: Math.max(20, Number(input.capacityParcelsPerDay) || 200),
      activeParcelsCount: 0,
      storageRacksCount: Math.max(1, Number(input.storageRacksCount) || 8),
      managerUid: input.applicantUid,
      managerName: input.applicantName.trim().slice(0, 120),
      staffUids: [input.applicantUid],
      status: 'pending',
      active: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<PickupStation, 'id'>);

    const stStaffId = `pst_${entityId}_${cleanIdPart(input.applicantUid).slice(0, 16)}`;
    batch.set(doc(db, 'pickup_station_staff', stStaffId), {
      stationId: entityId,
      stationName: input.companyName.trim().slice(0, 140),
      companyId: null,
      ownerUid: input.applicantUid,
      memberEmail: input.applicantEmail.trim().toLowerCase(),
      memberName: input.applicantName.trim().slice(0, 120),
      memberUid: input.applicantUid,
      roleId: 'station_manager',
      roleLabel: 'Station Manager',
      permissions: getOrgRolePermissions('station_manager'),
      status: 'active',
      invitedByUid: input.applicantUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<PickupStationStaff, 'id'>);
  }

  for (const docItem of input.documents || []) {
    if (!docItem.fileUrl.trim()) continue;
    batch.set(doc(collection(db, 'courier_documents')), {
      userId: input.applicantUid,
      ...(collectionName === 'couriers' ? { courierId: entityId } : {}),
      ...(collectionName === 'logistics_companies' ? { companyId: entityId } : {}),
      ...(collectionName === 'pickup_stations' ? { stationId: entityId } : {}),
      docType: docItem.docType,
      label: docItem.label.trim().slice(0, 120),
      fileUrl: docItem.fileUrl.trim().slice(0, 400),
      status: 'awaiting_review',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<CourierDocument, 'id'>);
  }

  batch.set(doc(collection(db, 'adminNotifications')), {
    actorId: input.applicantUid,
    actorName: input.applicantName.trim().slice(0, 120),
    type: 'logistics_partner_application',
    title: `New Logistics Application: ${input.companyName.trim().slice(0, 80)}`,
    body: `${input.orgType.replace(/_/g, ' ')} submitted in ${input.county} (${input.town}) awaiting verification.`,
    targetPath: '/admin?tab=logistics',
    read: false,
    createdAt: serverTimestamp(),
  });

  batch.set(doc(collection(db, 'logistics_audit_logs')), {
    actorUid: input.applicantUid,
    action: 'partner_application_submitted',
    targetCollection: collectionName,
    targetId: entityId,
    details: `${input.orgType} (${input.companyName}) applied in ${input.county}`,
    createdAt: serverTimestamp(),
  });

  await batch.commit();
  return { entityId, collectionName };
}

export async function reviewPartnerApplication(params: {
  targetCollection: 'logistics_companies' | 'couriers' | 'pickup_stations';
  entityId: string;
  recipientUid: string;
  entityName: string;
  decision: 'approved' | 'rejected' | 'suspended' | 'under_review';
  adminUid: string;
  reviewNote?: string;
}): Promise<void> {
  const batch = writeBatch(db);
  const isApproved = params.decision === 'approved';

  if (params.targetCollection === 'logistics_companies') {
    batch.update(doc(db, 'logistics_companies', params.entityId), {
      status: params.decision,
      verified: isApproved,
      ...(params.reviewNote ? { pendingChangesNote: params.reviewNote.trim().slice(0, 240) } : {}),
      updatedAt: serverTimestamp(),
    });
  } else if (params.targetCollection === 'couriers') {
    batch.update(doc(db, 'couriers', params.entityId), {
      status: params.decision,
      ...(params.decision === 'rejected' || params.decision === 'suspended' ? { online: false, availability: 'offline' } : {}),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(doc(db, 'pickup_stations', params.entityId), {
      status: params.decision === 'under_review' ? 'pending' : params.decision === 'rejected' ? 'suspended' : params.decision,
      active: isApproved,
      updatedAt: serverTimestamp(),
    });
  }

  // Also sync related verification docs if approved/rejected
  try {
    const fieldName =
      params.targetCollection === 'logistics_companies'
        ? 'companyId'
        : params.targetCollection === 'couriers'
          ? 'courierId'
          : 'stationId';
    const docSnap = await getDocs(
      query(collection(db, 'courier_documents'), where(fieldName, '==', params.entityId))
    );
    docSnap.forEach((d) => {
      batch.update(d.ref, {
        status: isApproved ? 'approved' : params.decision === 'rejected' ? 'rejected' : 'awaiting_review',
        reviewedByUid: params.adminUid,
        ...(params.reviewNote ? { reviewNote: params.reviewNote } : {}),
        updatedAt: serverTimestamp(),
      });
    });
  } catch {
    // Non-fatal
  }

  batch.set(doc(collection(db, 'logistics_notifications')), {
    recipientUid: params.recipientUid,
    ...(params.targetCollection === 'logistics_companies' ? { companyId: params.entityId } : {}),
    channel: 'in_app',
    title: `Application ${params.decision.toUpperCase()}: ${params.entityName}`,
    body:
      params.reviewNote ||
      (isApproved
        ? `Your Bonlee logistics account "${params.entityName}" is verified and active.`
        : `Status changed to ${params.decision}.`),
    link:
      params.targetCollection === 'couriers'
        ? '/courier'
        : params.targetCollection === 'pickup_stations'
          ? `/station/${params.entityId}`
          : `/logistics/${params.entityId}`,
    read: false,
    createdAt: serverTimestamp(),
  } satisfies Omit<LogisticsNotification, 'id'>);

  batch.set(doc(collection(db, 'logistics_audit_logs')), {
    actorUid: params.adminUid,
    action: `partner_application_${params.decision}`,
    targetCollection: params.targetCollection,
    targetId: params.entityId,
    details: `${params.entityName} marked ${params.decision}. ${params.reviewNote || ''}`.trim(),
    createdAt: serverTimestamp(),
  });

  await batch.commit();
}

export async function updateLogisticsCompanyProfile(params: {
  companyId: string;
  actorUid: string;
  isAdmin?: boolean;
  updates: Partial<LogisticsCompany>;
}): Promise<void> {
  const cleanUpdates: Record<string, unknown> = { ...params.updates };
  delete cleanUpdates.id;
  delete cleanUpdates.createdAt;
  delete cleanUpdates.ownerUid;

  await updateDoc(doc(db, 'logistics_companies', params.companyId), {
    ...cleanUpdates,
    ...(params.isAdmin ? {} : { status: 'pending' }),
    updatedAt: serverTimestamp(),
  });

  await setDoc(doc(collection(db, 'logistics_audit_logs')), {
    actorUid: params.actorUid,
    action: 'logistics_company_updated',
    targetCollection: 'logistics_companies',
    targetId: params.companyId,
    details: `Company profile updated (${Object.keys(cleanUpdates).join(', ')})`,
    createdAt: serverTimestamp(),
  });
}

export async function saveCourierDocument(params: {
  userId: string;
  courierId?: string;
  companyId?: string;
  stationId?: string;
  docType: VerificationDocType;
  label: string;
  fileUrl: string;
}): Promise<string> {
  const ref = doc(collection(db, 'courier_documents'));
  await setDoc(ref, {
    userId: params.userId,
    ...(params.courierId ? { courierId: params.courierId } : {}),
    ...(params.companyId ? { companyId: params.companyId } : {}),
    ...(params.stationId ? { stationId: params.stationId } : {}),
    docType: params.docType,
    label: params.label.trim().slice(0, 120),
    fileUrl: params.fileUrl.trim().slice(0, 400),
    status: 'awaiting_review',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } satisfies Omit<CourierDocument, 'id'>);
  return ref.id;
}

// ---------------------------------------------------------------------------
// 2. Branches, Pickup Stations, Couriers, Zones, Methods, Rates & Staff CRUD
// ---------------------------------------------------------------------------
export async function saveLogisticsBranch(
  branch: Omit<LogisticsBranch, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const ref = branch.id ? doc(db, 'logistics_branches', branch.id) : doc(collection(db, 'logistics_branches'));
  await setDoc(
    ref,
    {
      ...branch,
      staffUids: branch.staffUids || [],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return ref.id;
}

export async function savePickupStation(
  station: Omit<PickupStation, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  options?: { isAdmin?: boolean }
): Promise<string> {
  const ref = station.id ? doc(db, 'pickup_stations', station.id) : doc(collection(db, 'pickup_stations'));
  const isAdmin = Boolean(options?.isAdmin);
  await setDoc(
    ref,
    {
      ...station,
      status: isAdmin ? station.status || 'approved' : 'pending',
      active: isAdmin ? Boolean(station.active) : false,
      staffUids: station.staffUids || [station.ownerUid].filter(Boolean),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return ref.id;
}

export async function saveCourierProfile(
  courier: Omit<Courier, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
  options?: { isAdmin?: boolean }
): Promise<string> {
  const ref = courier.id ? doc(db, 'couriers', courier.id) : doc(collection(db, 'couriers'));
  const isAdmin = Boolean(options?.isAdmin);
  await setDoc(
    ref,
    {
      ...courier,
      status: isAdmin ? courier.status || 'approved' : 'pending',
      online: isAdmin ? Boolean(courier.online) : false,
      staffUids: courier.staffUids || [courier.userId].filter(Boolean),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return ref.id;
}

export async function updateCourierOnlineStatus(params: {
  courierId: string;
  online: boolean;
}): Promise<void> {
  // Rule-strict: non-admin courier status toggle updates ONLY ['online', 'updatedAt']
  await updateDoc(doc(db, 'couriers', params.courierId), {
    online: params.online,
    updatedAt: serverTimestamp(),
  });
}

export async function saveDeliveryZone(
  zone: Omit<DeliveryZone, 'id' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const ref = zone.id ? doc(db, 'delivery_zones', zone.id) : doc(collection(db, 'delivery_zones'));
  await setDoc(
    ref,
    {
      ...zone,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return ref.id;
}

export async function saveDeliveryMethod(
  method: Omit<DeliveryMethodConfig, 'id' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const ref = method.id ? doc(db, 'delivery_methods', method.id) : doc(collection(db, 'delivery_methods'));
  await setDoc(
    ref,
    {
      ...method,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return ref.id;
}

export async function saveDeliveryRate(
  rate: Omit<DeliveryRate, 'id' | 'updatedAt'> & { id?: string }
): Promise<string> {
  const ref = rate.id ? doc(db, 'delivery_rates', rate.id) : doc(collection(db, 'delivery_rates'));
  await setDoc(
    ref,
    {
      ...rate,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return ref.id;
}

export async function deleteCanonicalLogisticsDoc(
  colName: 'logistics_branches' | 'pickup_stations' | 'delivery_zones' | 'delivery_methods' | 'delivery_rates',
  id: string
): Promise<void> {
  await deleteDoc(doc(db, colName, id));
}

export async function addLogisticsStaffMember(params: {
  company: Pick<LogisticsCompany, 'id' | 'companyName' | 'companyType' | 'ownerUid'>;
  memberName: string;
  memberEmail: string;
  memberUid?: string;
  roleId: LogisticsStaff['roleId'];
  roleLabel: string;
  assignedBranchIds?: string[];
  assignedStationIds?: string[];
  invitedByUid: string;
  invitedByName?: string;
}): Promise<string> {
  const safeUid = params.memberUid?.trim();
  const docId = `stf_${cleanIdPart(params.company.id).slice(0, 18)}_${Date.now().toString(36)}`;
  await setDoc(doc(db, 'logistics_staff', docId), {
    companyId: params.company.id,
    companyName: params.company.companyName,
    companyType: params.company.companyType,
    ownerUid: params.company.ownerUid,
    memberEmail: params.memberEmail.trim().toLowerCase(),
    memberName: params.memberName.trim().slice(0, 120),
    ...(safeUid ? { memberUid: safeUid } : {}),
    roleId: params.roleId,
    roleLabel: params.roleLabel,
    permissions: getOrgRolePermissions(params.roleId),
    ...(params.assignedBranchIds?.length ? { assignedBranchIds: params.assignedBranchIds } : {}),
    ...(params.assignedStationIds?.length ? { assignedStationIds: params.assignedStationIds } : {}),
    status: safeUid ? 'active' : 'invited',
    invitedByUid: params.invitedByUid,
    ...(params.invitedByName ? { invitedByName: params.invitedByName.slice(0, 120) } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } satisfies Omit<LogisticsStaff, 'id'>);
  return docId;
}

export async function updateLogisticsStaffMember(params: {
  staffId: string;
  updates: Partial<LogisticsStaff>;
}): Promise<void> {
  const clean: Record<string, unknown> = { ...params.updates };
  delete clean.id;
  delete clean.createdAt;
  await updateDoc(doc(db, 'logistics_staff', params.staffId), {
    ...clean,
    updatedAt: serverTimestamp(),
  });
}

export async function removeLogisticsStaffMember(staffId: string): Promise<void> {
  await deleteDoc(doc(db, 'logistics_staff', staffId));
}

export async function addStationStaffMember(params: {
  station: Pick<PickupStation, 'id' | 'name' | 'companyId' | 'ownerUid'>;
  memberName: string;
  memberEmail: string;
  memberUid?: string;
  roleId: 'station_manager' | 'station_clerk';
  invitedByUid: string;
}): Promise<string> {
  const safeUid = params.memberUid?.trim();
  const docId = `pst_${cleanIdPart(params.station.id).slice(0, 18)}_${Date.now().toString(36)}`;
  await setDoc(doc(db, 'pickup_station_staff', docId), {
    stationId: params.station.id,
    stationName: params.station.name,
    companyId: params.station.companyId || null,
    ownerUid: params.station.ownerUid,
    memberEmail: params.memberEmail.trim().toLowerCase(),
    memberName: params.memberName.trim().slice(0, 120),
    ...(safeUid ? { memberUid: safeUid } : {}),
    roleId: params.roleId,
    roleLabel: params.roleId === 'station_manager' ? 'Station Manager' : 'Station Clerk',
    permissions: getOrgRolePermissions(params.roleId),
    status: safeUid ? 'active' : 'invited',
    invitedByUid: params.invitedByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } satisfies Omit<PickupStationStaff, 'id'>);
  return docId;
}

export async function removeStationStaffMember(staffId: string): Promise<void> {
  await deleteDoc(doc(db, 'pickup_station_staff', staffId));
}

// ---------------------------------------------------------------------------
// 3. Shipment Creation (Payment-Locked) & Payment Release Gate
// ---------------------------------------------------------------------------
export interface CreateShipmentOrderGroupInput {
  orderId: string;
  orderNumber: string;
  suborderId: string;
  buyerUid: string;
  sellerId: string;
  sellerName: string;
  originCounty: string;
  originTown: string;
  originAddress: string;
  destinationCounty: string;
  destinationTown: string;
  destinationAddress: string;
  deliveryMethodCode: DeliveryMethodCode;
  speedTier: DeliverySpeedTier;
  orchestrationMode?: OrchestrationMode;
  preferredCompanyId?: string;
  pickupStation?: PickupStation | null;
  items: Array<{
    productId: string;
    name: string;
    sku: string;
    quantity: number;
    weightKg?: number;
    handlingTags?: HandlingTag[];
  }>;
  totalWeightKg?: number;
  dimensionsCm?: string;
  subtotalKES: number;
  deliveryFeeKES: number;
  productCommissionRatePercent: number;
  availableCompanies?: LogisticsCompany[];
  deliveryRates?: DeliveryRate[];
  deliveryZones?: DeliveryZone[];
  pickupStations?: PickupStation[];
  branches?: LogisticsBranch[];
  preGeneratedTrackingNumber?: string;
}

type CreatedShipmentSummary = {
  shipmentId: string;
  trackingNumber: string;
  assignedCompanyId: string;
  assignedCompanyName: string;
};

type FirestoreSetWriter = {
  set(documentRef: DocumentReference<DocumentData>, data: WithFieldValue<DocumentData>): unknown;
};

function writeShipmentGroupToWriter(
  writer: FirestoreSetWriter,
  input: CreateShipmentOrderGroupInput
): CreatedShipmentSummary {
  const companies: LogisticsCompany[] =
    input.availableCompanies && input.availableCompanies.length > 0
      ? input.availableCompanies
      : [
          {
            ...(DEFAULT_ADBAY_COMPANY as unknown as LogisticsCompany),
            deliveryCapabilities: [...DEFAULT_ADBAY_COMPANY.deliveryCapabilities],
            serviceCounties: [...KENYA_COUNTIES],
            serviceTowns: ['All Towns'],
          },
        ];

    const hasFragile = input.items.some((i) => i.handlingTags?.includes('fragile'));
    const allocation = scoreAndSelectLogisticsCompany({
      companies,
      rates:
        input.deliveryRates && input.deliveryRates.length > 0
          ? input.deliveryRates
          : (DEFAULT_DELIVERY_RATES as unknown as DeliveryRate[]),
      zones:
        input.deliveryZones && input.deliveryZones.length > 0
          ? input.deliveryZones
          : (DEFAULT_DELIVERY_ZONES as unknown as DeliveryZone[]),
      stations: input.pickupStations,
      originCounty: input.originCounty,
      destinationCounty: input.destinationCounty,
      destinationTown: input.destinationTown,
      deliveryMethodCode: input.deliveryMethodCode,
      speedTier: input.speedTier,
      weightKg: input.totalWeightKg ?? 1,
      dimensionsCm: input.dimensionsCm || '30x22x16',
      fragile: hasFragile,
      pickupStation: input.pickupStation,
      orchestrationMode: input.orchestrationMode || 'auto',
      preferredCompanyId: input.preferredCompanyId,
    });

    const shipmentRef = doc(db, 'shipments', input.suborderId);
    const trackingNumber = input.preGeneratedTrackingNumber || generateTrackingNumber('ADB');
    const parcelCode = generateParcelCode(trackingNumber, 1);
    const barcodeValue = buildCode128Payload(parcelCode);
    const qrPayload = buildQrPayload({
      trackingNumber,
      parcelCode,
      shipmentId: shipmentRef.id,
      orderNumber: input.orderNumber,
      destinationCounty: input.destinationCounty,
      destinationTown: input.destinationTown,
    });

    const dims = parseDimensionsCm(input.dimensionsCm || '30x22x16');
    const weightKg = Math.max(0.25, Number(input.totalWeightKg) || 1);
    const chargeableWeightKg = calculateChargeableWeightKg(weightKg, dims.lengthCm, dims.widthCm, dims.heightCm);
    const shippingChargeKES = Math.max(0, Math.round(input.deliveryFeeKES));

    const split = computeSeparatedFinancialSplit({
      subtotalKES: input.subtotalKES,
      productCommissionRatePercent: input.productCommissionRatePercent,
      deliveryFeeKES: shippingChargeKES,
      primaryCompanyId: allocation.selectedCompany.id,
      primaryOrgType: allocation.selectedCompany.companyType,
      hasPickupStation: Boolean(input.pickupStation),
      stationHandlingFeeKES: input.pickupStation?.handlingFeeKES ?? allocation.quote.stationHandlingFeeKES,
    });

    buildShipmentRoutePlan({
      originCounty: input.originCounty,
      originTown: input.originTown,
      originAddress: input.originAddress,
      destinationCounty: input.destinationCounty,
      destinationTown: input.destinationTown,
      destinationAddress: input.destinationAddress,
      deliveryMethodCode: input.deliveryMethodCode,
      primaryCompany: allocation.selectedCompany,
      pickupStation: input.pickupStation,
      branches:
        input.branches && input.branches.length > 0
          ? input.branches
          : (DEFAULT_LOGISTICS_BRANCHES as unknown as LogisticsBranch[]),
      totalShippingChargeKES: shippingChargeKES,
    });

    const combinedStaffUids = Array.from(
      new Set([
        input.sellerId,
        ...(allocation.selectedCompany.staffUids || []),
        ...(input.pickupStation?.staffUids || []),
      ])
    )
      .filter((u) => typeof u === 'string' && u.length > 0)
      .slice(0, 25);

    const nowMs = Date.now();
    const batch = writer;

    // Zero-PII strict: NO customerName, customerPhone, customerEmail on operational shipment docs
    const shipmentDoc: Omit<Shipment, 'id'> = {
      trackingNumber,
      barcodeValue,
      qrPayload,
      parentOrderId: input.orderId,
      orderNumber: input.orderNumber,
      suborderId: input.suborderId,
      customerId: input.buyerUid,
      sellerId: input.sellerId,
      sellerName: input.sellerName,
      originCounty: input.originCounty,
      originTown: input.originTown,
      originAddress: input.originAddress,
      destinationCounty: input.destinationCounty,
      destinationTown: input.destinationTown,
      destinationAddress: input.destinationAddress,
      zoneTier: allocation.quote.zoneTier,
      distanceKm: allocation.quote.distanceKm,
      pickupStationId: input.pickupStation?.id || null,
      ...(input.pickupStation?.name ? { pickupStationName: input.pickupStation.name } : {}),
      ...(input.pickupStation?.stationCode ? { pickupStationCode: input.pickupStation.stationCode } : {}),
      fulfilmentMode: mapMethodCodeToFulfilmentMode(input.deliveryMethodCode, allocation.selectedCompany),
      deliveryMethodCode: input.deliveryMethodCode,
      speedTier: input.speedTier,
      orchestrationMode: allocation.orchestrationMode,
      assignedCompanyId: allocation.selectedCompany.id,
      assignedCompanyName: allocation.selectedCompany.companyName,
      assignedCourierUid: null,
      weightKg,
      chargeableWeightKg,
      dimensionsCm: input.dimensionsCm || '30x22x16',
      parcelCount: 1,
      subtotalKES: Math.round(input.subtotalKES),
      shippingChargeKES,
      carrierFeeKES: split.carrierNetKES,
      courierPayoutKES: split.courierPayoutKES,
      stationHandlingFeeKES: split.stationHandlingFeeKES,
      platformLogisticsFeeKES: split.platformDeliveryCommissionKES,
      // Payment-Before-Fulfilment Lock: strictly locked on order creation
      paymentVerified: false,
      releasedForFulfilment: false,
      status: 'awaiting_payment',
      allocationScore: allocation.score,
      allocationReason: allocation.reason,
      currentCustodyType: 'seller',
      currentCustodyHolderUid: input.sellerId,
      currentLocationLabel: `${input.originTown}, ${input.originCounty}`,
      slaDispatchDeadlineMs: nowMs + 24 * 3600_000,
      slaDeliveryDeadlineMs: nowMs + (allocation.quote.estimatedHoursMax || 48) * 3600_000,
      deliveryOtpStatus: 'none',
      collectionOtpStatus: 'none',
      staffUids: combinedStaffUids,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    batch.set(shipmentRef, shipmentDoc);

    // 2. shipment_items
    for (const item of input.items) {
      const itemRef = doc(collection(db, 'shipment_items'));
      batch.set(itemRef, {
        shipmentId: shipmentRef.id,
        parentOrderId: input.orderId,
        suborderId: input.suborderId,
        sellerId: input.sellerId,
        customerId: input.buyerUid,
        productId: item.productId,
        name: item.name.slice(0, 180),
        sku: item.sku.slice(0, 60),
        quantity: Math.max(1, item.quantity),
        weightKg: Math.max(0.1, Number(item.weightKg) || 1),
        ...(item.handlingTags?.length ? { handlingTags: item.handlingTags } : {}),
        fragile: Boolean(item.handlingTags?.includes('fragile')),
        createdAt: serverTimestamp(),
      } satisfies Omit<ShipmentItem, 'id'>);
    }

    // 3. parcels
    const parcelRef = doc(db, 'parcels', parcelCode);
    batch.set(parcelRef, {
      parcelCode,
      shipmentId: shipmentRef.id,
      trackingNumber,
      parentOrderId: input.orderId,
      sellerId: input.sellerId,
      customerId: input.buyerUid,
      weightKg,
      lengthCm: dims.lengthCm,
      widthCm: dims.widthCm,
      heightCm: dims.heightCm,
      handlingTags: Array.from(
        new Set(input.items.flatMap((i) => i.handlingTags || []))
      ).slice(0, 12) as HandlingTag[],
      fragile: hasFragile,
      barcodeValue,
      qrPayload,
      currentCustodyUid: input.sellerId,
      status: 'awaiting_payment',
      staffUids: combinedStaffUids,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<Parcel, 'id'>);

    // 4. tracking_events (actorUid = buyerUid at checkout creation)
    batch.set(doc(collection(db, 'tracking_events')), {
      shipmentId: shipmentRef.id,
      parcelId: parcelCode,
      trackingNumber,
      customerId: input.buyerUid,
      sellerId: input.sellerId,
      companyId: allocation.selectedCompany.id,
      eventType: 'shipment_created',
      description: `Independent seller shipment created in awaiting_payment lock. Payment must verify before seller prep/dispatch.`,
      locationLabel: `${input.originTown}, ${input.originCounty}`,
      county: input.originCounty,
      actorUid: input.buyerUid,
      actorName: 'Checkout Engine',
      actorRole: 'customer',
      createdAt: serverTimestamp(),
    } satisfies Omit<TrackingEvent, 'id'>);

    // 5. logistics_transactions (held until payment verified + delivery verified)
    for (const line of split.lines) {
      batch.set(doc(collection(db, 'logistics_transactions')), {
        shipmentId: shipmentRef.id,
        trackingNumber,
        parentOrderId: input.orderId,
        sellerId: input.sellerId,
        companyId: line.companyId,
        courierUid: null,
        stationId: input.pickupStation?.id || null,
        recipientUid:
          line.txType === 'station_handling_fee' && input.pickupStation?.ownerUid
            ? input.pickupStation.ownerUid
            : allocation.selectedCompany.ownerUid || DEFAULT_ADBAY_COMPANY_ID,
        txType: line.txType,
        grossKES: line.grossKES,
        feeKES: line.feeKES,
        taxKES: line.taxKES,
        netKES: line.netKES,
        eligibleForSettlement: false,
        status: 'held',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      } satisfies Omit<LogisticsTransaction, 'id'>);
    }

    batch.set(doc(collection(db, 'logistics_audit_logs')), {
      actorUid: input.buyerUid,
      action: 'shipment_created_awaiting_payment',
      targetCollection: 'shipments',
      targetId: shipmentRef.id,
      details: `${trackingNumber} created for ${input.orderNumber} (${allocation.selectedCompany.companyName})`,
      createdAt: serverTimestamp(),
    });

  return {
    shipmentId: shipmentRef.id,
    trackingNumber,
    assignedCompanyId: allocation.selectedCompany.id,
    assignedCompanyName: allocation.selectedCompany.companyName,
  };
}

export function writeShipmentsIntoTransaction(
  tx: Transaction,
  groups: CreateShipmentOrderGroupInput[]
): CreatedShipmentSummary[] {
  return groups.map((input) => writeShipmentGroupToWriter(tx, input));
}

export async function createShipmentsForOrder(
  groups: CreateShipmentOrderGroupInput[],
  options?: { tx?: Transaction }
): Promise<CreatedShipmentSummary[]> {
  if (options?.tx) {
    return writeShipmentsIntoTransaction(options.tx, groups);
  }
  const results: CreatedShipmentSummary[] = [];
  for (const input of groups) {
    const batch = writeBatch(db);
    const summary = writeShipmentGroupToWriter(batch, input);
    await batch.commit();
    results.push(summary);
  }
  return results;
}

export async function releaseOrderShipmentsOnPaymentVerified(params: {
  orderId: string;
  orderNumber: string;
  actorUid: string;
  actorName: string;
  actorRole?: string;
}): Promise<number> {
  const shipSnap = await getDocs(
    query(collection(db, 'shipments'), where('parentOrderId', '==', params.orderId))
  );
  if (shipSnap.empty) return 0;

  const nowMs = Date.now();
  const batch = writeBatch(db);
  let releasedCount = 0;

  for (const sDoc of shipSnap.docs) {
    const s = sDoc.data() as Shipment;
    if (s.paymentVerified && s.releasedForFulfilment) continue;
    releasedCount += 1;

    batch.update(sDoc.ref, {
      paymentVerified: true,
      releasedForFulfilment: true,
      paymentVerifiedAtMs: nowMs,
      status: 'pending_seller_prep' as ShipmentLifecycleStatus,
      slaDispatchDeadlineMs: nowMs + 24 * 3600_000,
      updatedAt: serverTimestamp(),
    });

    const parcelCode = generateParcelCode(s.trackingNumber, 1);
    const parcelRef = doc(db, 'parcels', parcelCode);
    const parcelSnap = await getDoc(parcelRef).catch(() => null);
    if (parcelSnap?.exists()) {
      batch.update(parcelRef, {
        status: 'pending_seller_prep',
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(collection(db, 'tracking_events')), {
      shipmentId: sDoc.id,
      parcelId: parcelCode,
      trackingNumber: s.trackingNumber,
      customerId: s.customerId,
      sellerId: s.sellerId,
      companyId: s.assignedCompanyId,
      eventType: 'payment_verified_released',
      description: `Prepaid payment verified (${params.orderNumber}). Shipment unlocked for seller preparation & carrier dispatch.`,
      locationLabel: `${s.originTown}, ${s.originCounty}`,
      county: s.originCounty,
      actorUid: params.actorUid,
      actorName: params.actorName,
      actorRole: params.actorRole || 'admin',
      createdAt: serverTimestamp(),
    } satisfies Omit<TrackingEvent, 'id'>);

    batch.set(doc(collection(db, 'logistics_notifications')), {
      recipientUid: s.sellerId,
      shipmentId: sDoc.id,
      companyId: s.assignedCompanyId,
      channel: 'in_app',
      title: `Payment Verified — Pack Shipment ${s.trackingNumber}`,
      body: `Order ${params.orderNumber} payment is verified. Prepare parcel for ${s.assignedCompanyName}.`,
      link: `/shipments/${sDoc.id}`,
      read: false,
      createdAt: serverTimestamp(),
    } satisfies Omit<LogisticsNotification, 'id'>);

    batch.set(doc(collection(db, 'logistics_audit_logs')), {
      actorUid: params.actorUid,
      action: 'shipment_payment_verified_released',
      targetCollection: 'shipments',
      targetId: sDoc.id,
      details: `Unlocked ${s.trackingNumber} for ${params.orderNumber}`,
      createdAt: serverTimestamp(),
    });
  }

  if (releasedCount > 0) {
    await batch.commit();
  }
  return releasedCount;
}

export async function markShipmentPacked(params: {
  shipment: Shipment;
  actorUid: string;
  actorName: string;
}): Promise<void> {
  const gate = canTransitionShipmentStatus({
    currentStatus: params.shipment.status,
    nextStatus: 'ready_for_dispatch',
    paymentVerified: params.shipment.paymentVerified,
    releasedForFulfilment: params.shipment.releasedForFulfilment,
  });
  if (!gate.allowed) {
    throw new Error(gate.reason || 'Payment must be verified before packing shipment.');
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'shipments', params.shipment.id), {
    status: 'ready_for_dispatch',
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'parcels', generateParcelCode(params.shipment.trackingNumber, 1)), {
    status: 'ready_for_dispatch',
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'tracking_events')), {
    shipmentId: params.shipment.id,
    trackingNumber: params.shipment.trackingNumber,
    customerId: params.shipment.customerId,
    sellerId: params.shipment.sellerId,
    companyId: params.shipment.assignedCompanyId,
    eventType: 'parcel_packed',
    description: `Seller (${params.actorName}) packed parcel with barcode & QR label, ready for courier collection.`,
    locationLabel: `${params.shipment.originTown}, ${params.shipment.originCounty}`,
    county: params.shipment.originCounty,
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: 'seller',
    createdAt: serverTimestamp(),
  } satisfies Omit<TrackingEvent, 'id'>);

  await batch.commit();
}

// ---------------------------------------------------------------------------
// 4. Assignments, Acceptance & Lifecycle Updates
// ---------------------------------------------------------------------------
export async function assignShipmentToCourierOrCompany(params: {
  shipment: Shipment;
  companyId: string;
  companyName: string;
  courierUid?: string | null;
  courierName?: string;
  vehicleType?: VehicleKind;
  vehiclePlate?: string;
  allocationMode?: OrchestrationMode;
  assignedByUid: string;
  assignedByName: string;
}): Promise<string> {
  if (!params.shipment.paymentVerified || !params.shipment.releasedForFulfilment) {
    throw new Error('Payment Pending: Verify order payment before dispatching couriers.');
  }

  const assignmentRef = doc(collection(db, 'shipment_assignments'));
  const nextStaff = Array.from(
    new Set([
      ...(params.shipment.staffUids || []),
      ...(params.courierUid ? [params.courierUid] : []),
    ])
  ).slice(0, 25);

  const isDirectOffer = Boolean(params.courierUid);
  const nextStatus: ShipmentLifecycleStatus = isDirectOffer ? 'assigned' : 'ready_for_dispatch';

  const batch = writeBatch(db);
  batch.set(assignmentRef, {
    shipmentId: params.shipment.id,
    trackingNumber: params.shipment.trackingNumber,
    sellerId: params.shipment.sellerId,
    companyId: params.companyId,
    companyName: params.companyName,
    courierUid: params.courierUid || null,
    ...(params.courierName ? { courierName: params.courierName } : {}),
    ...(params.vehicleType ? { vehicleType: params.vehicleType } : {}),
    ...(params.vehiclePlate ? { vehiclePlate: params.vehiclePlate.toUpperCase() } : {}),
    allocationMode: params.allocationMode || 'manual',
    score: params.shipment.allocationScore || 95,
    status: isDirectOffer ? 'accepted' : 'offered',
    assignedByUid: params.assignedByUid,
    ...(isDirectOffer ? { acceptedAtMs: Date.now() } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  } satisfies Omit<ShipmentAssignment, 'id'>);

  batch.update(doc(db, 'shipments', params.shipment.id), {
    assignedCompanyId: params.companyId,
    assignedCompanyName: params.companyName,
    assignedCourierUid: params.courierUid || null,
    ...(params.courierName ? { assignedCourierName: params.courierName } : {}),
    ...(params.vehicleType ? { vehicleType: params.vehicleType } : {}),
    ...(params.vehiclePlate ? { vehiclePlate: params.vehiclePlate.toUpperCase() } : {}),
    orchestrationMode: params.allocationMode || 'manual',
    status: nextStatus,
    staffUids: nextStaff,
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'parcels', generateParcelCode(params.shipment.trackingNumber, 1)), {
    assignedCourierUid: params.courierUid || null,
    status: nextStatus,
    staffUids: nextStaff,
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(collection(db, 'tracking_events')), {
    shipmentId: params.shipment.id,
    trackingNumber: params.shipment.trackingNumber,
    customerId: params.shipment.customerId,
    sellerId: params.shipment.sellerId,
    companyId: params.companyId,
    eventType: 'assigned',
    description: params.courierName
      ? `Dispatched to ${params.courierName} (${params.companyName})${params.vehiclePlate ? ` · ${params.vehiclePlate.toUpperCase()}` : ''}.`
      : `Broadcast as open courier dispatch job under ${params.companyName}.`,
    locationLabel: params.shipment.currentLocationLabel,
    county: params.shipment.originCounty,
    actorUid: params.assignedByUid,
    actorName: params.assignedByName,
    actorRole: 'dispatcher',
    createdAt: serverTimestamp(),
  } satisfies Omit<TrackingEvent, 'id'>);

  if (params.courierUid) {
    batch.set(doc(collection(db, 'logistics_notifications')), {
      recipientUid: params.courierUid,
      shipmentId: params.shipment.id,
      companyId: params.companyId,
      channel: 'in_app',
      title: `Assigned Delivery: ${params.shipment.trackingNumber}`,
      body: `Pickup at ${params.shipment.originTown} -> ${params.shipment.destinationTown}, ${params.shipment.destinationCounty}.`,
      link: `/courier`,
      read: false,
      createdAt: serverTimestamp(),
    } satisfies Omit<LogisticsNotification, 'id'>);
  }

  await batch.commit();
  return assignmentRef.id;
}

export async function respondToShipmentAssignment(params: {
  assignment: ShipmentAssignment;
  shipment: Shipment;
  courierUid: string;
  courierName: string;
  vehicleType?: VehicleKind;
  vehiclePlate?: string;
  decision: 'accepted' | 'rejected';
  rejectedReason?: string;
}): Promise<void> {
  if (!params.shipment.paymentVerified || !params.shipment.releasedForFulfilment) {
    throw new Error('Shipment is awaiting payment verification.');
  }

  const batch = writeBatch(db);
  if (params.decision === 'accepted') {
    const nextStaff = Array.from(new Set([...(params.shipment.staffUids || []), params.courierUid])).slice(0, 25);
    batch.update(doc(db, 'shipment_assignments', params.assignment.id), {
      courierUid: params.courierUid,
      courierName: params.courierName,
      ...(params.vehicleType ? { vehicleType: params.vehicleType } : {}),
      ...(params.vehiclePlate ? { vehiclePlate: params.vehiclePlate.toUpperCase() } : {}),
      status: 'accepted',
      acceptedAtMs: Date.now(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'shipments', params.shipment.id), {
      assignedCourierUid: params.courierUid,
      assignedCourierName: params.courierName,
      ...(params.vehicleType ? { vehicleType: params.vehicleType } : {}),
      ...(params.vehiclePlate ? { vehiclePlate: params.vehiclePlate.toUpperCase() } : {}),
      status: 'assigned',
      staffUids: nextStaff,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'parcels', generateParcelCode(params.shipment.trackingNumber, 1)), {
      assignedCourierUid: params.courierUid,
      status: 'assigned',
      staffUids: nextStaff,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(collection(db, 'tracking_events')), {
      shipmentId: params.shipment.id,
      trackingNumber: params.shipment.trackingNumber,
      customerId: params.shipment.customerId,
      sellerId: params.shipment.sellerId,
      companyId: params.shipment.assignedCompanyId,
      eventType: 'courier_accepted',
      description: `Courier ${params.courierName} accepted pickup assignment.`,
      locationLabel: params.shipment.currentLocationLabel,
      county: params.shipment.originCounty,
      actorUid: params.courierUid,
      actorName: params.courierName,
      actorRole: 'courier',
      createdAt: serverTimestamp(),
    } satisfies Omit<TrackingEvent, 'id'>);
  } else {
    batch.update(doc(db, 'shipment_assignments', params.assignment.id), {
      status: 'rejected',
      ...(params.rejectedReason ? { rejectedReason: params.rejectedReason } : {}),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'shipments', params.shipment.id), {
      assignedCourierUid: null,
      status: 'ready_for_dispatch',
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

export async function updateShipmentLifecycleStatus(params: {
  shipment: Shipment;
  nextStatus: ShipmentLifecycleStatus;
  locationLabel?: string;
  county?: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  isAdmin?: boolean;
  description?: string;
}): Promise<void> {
  const gate = canTransitionShipmentStatus({
    currentStatus: params.shipment.status,
    nextStatus: params.nextStatus,
    paymentVerified: params.shipment.paymentVerified,
    releasedForFulfilment: params.shipment.releasedForFulfilment,
    isAdmin: params.isAdmin,
  });
  if (!gate.allowed) {
    throw new Error(gate.reason || 'Transition not permitted.');
  }

  const eventMap: Partial<Record<ShipmentLifecycleStatus, TrackingEventType>> = {
    pending_seller_prep: 'payment_verified_released',
    ready_for_dispatch: 'parcel_packed',
    assigned: 'assigned',
    picked_up: 'pickup_scanned',
    at_origin_hub: 'hub_arrived',
    in_transit: 'hub_departed',
    intercounty_transfer: 'hub_departed',
    at_destination_hub: 'hub_arrived',
    out_for_delivery: 'out_for_delivery',
    at_pickup_station: 'station_received',
    ready_for_collection: 'ready_for_collection',
    delivered: 'delivered',
    collected: 'collected',
    returned: 'returned',
    cancelled: 'cancelled',
  };

  const batch = writeBatch(db);
  batch.update(doc(db, 'shipments', params.shipment.id), {
    status: params.nextStatus,
    ...(params.locationLabel ? { currentLocationLabel: params.locationLabel } : {}),
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'parcels', generateParcelCode(params.shipment.trackingNumber, 1)), {
    status: params.nextStatus,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(collection(db, 'tracking_events')), {
    shipmentId: params.shipment.id,
    trackingNumber: params.shipment.trackingNumber,
    customerId: params.shipment.customerId,
    sellerId: params.shipment.sellerId,
    companyId: params.shipment.assignedCompanyId,
    eventType: eventMap[params.nextStatus] || 'custody_transferred',
    description: params.description || `Shipment status updated to ${params.nextStatus.replace(/_/g, ' ')}.`,
    locationLabel: params.locationLabel || params.shipment.currentLocationLabel,
    county: params.county || params.shipment.destinationCounty,
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole,
    createdAt: serverTimestamp(),
  } satisfies Omit<TrackingEvent, 'id'>);

  await batch.commit();
}

// ---------------------------------------------------------------------------
// 5. Chain-of-Custody Handovers, Station Intake & Offline Scan Sync
// ---------------------------------------------------------------------------
export async function recordShipmentCustodyTransfer(params: {
  shipment: Shipment;
  handoverType: ParcelCustodyEvent['handoverType'];
  scanMethod: ParcelCustodyEvent['scanMethod'];
  nextStatus: ShipmentLifecycleStatus;
  newCustodyType: Shipment['currentCustodyType'];
  toUid: string;
  toName: string;
  locationLabel: string;
  county: string;
  storageBinCode?: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  stationCountDelta?: number;
}): Promise<void> {
  if (!params.shipment.paymentVerified || !params.shipment.releasedForFulfilment) {
    throw new Error('Payment Pending: Cannot scan custody until payment is verified.');
  }

  const parcelCode = generateParcelCode(params.shipment.trackingNumber, 1);
  const batch = writeBatch(db);

  batch.set(doc(collection(db, 'parcel_custody_events')), {
    shipmentId: params.shipment.id,
    parcelId: parcelCode,
    trackingNumber: params.shipment.trackingNumber,
    customerId: params.shipment.customerId,
    sellerId: params.shipment.sellerId,
    fromUid: params.shipment.currentCustodyHolderUid || params.shipment.sellerId,
    fromName: params.shipment.currentLocationLabel,
    toUid: params.toUid,
    toName: params.toName,
    handoverType: params.handoverType,
    scanMethod: params.scanMethod,
    locationLabel: params.locationLabel,
    actorUid: params.actorUid,
    createdAt: serverTimestamp(),
  } satisfies Omit<ParcelCustodyEvent, 'id'>);

  batch.update(doc(db, 'shipments', params.shipment.id), {
    status: params.nextStatus,
    currentCustodyType: params.newCustodyType,
    currentCustodyHolderUid: params.toUid,
    currentLocationLabel: params.locationLabel,
    ...(params.storageBinCode ? { storageBinCode: params.storageBinCode } : {}),
    ...(params.nextStatus === 'ready_for_collection' || params.nextStatus === 'at_pickup_station'
      ? { collectionExpiresAtMs: Date.now() + 7 * 24 * 3600_000 }
      : {}),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'parcels', parcelCode), {
    status: params.nextStatus,
    currentCustodyUid: params.toUid,
    ...(params.storageBinCode ? { storageBinCode: params.storageBinCode } : {}),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(collection(db, 'tracking_events')), {
    shipmentId: params.shipment.id,
    parcelId: parcelCode,
    trackingNumber: params.shipment.trackingNumber,
    customerId: params.shipment.customerId,
    sellerId: params.shipment.sellerId,
    companyId: params.shipment.assignedCompanyId,
    eventType:
      params.handoverType === 'seller_to_courier'
        ? 'pickup_scanned'
        : params.handoverType === 'courier_to_station'
          ? 'station_received'
          : 'custody_transferred',
    description: `${params.handoverType.replace(/_/g, ' ')} verified via ${params.scanMethod.toUpperCase()} by ${params.actorName} at ${params.locationLabel}${params.storageBinCode ? ` (Bin ${params.storageBinCode})` : ''}.`,
    locationLabel: params.locationLabel,
    county: params.county,
    actorUid: params.actorUid,
    actorName: params.actorName,
    actorRole: params.actorRole,
    createdAt: serverTimestamp(),
  } satisfies Omit<TrackingEvent, 'id'>);

  await batch.commit();

  if (params.shipment.pickupStationId && params.stationCountDelta && params.stationCountDelta !== 0) {
    try {
      const stSnap = await getDoc(doc(db, 'pickup_stations', params.shipment.pickupStationId));
      if (stSnap.exists()) {
        const cur = Number(stSnap.data()?.activeParcelsCount || 0);
        await updateDoc(stSnap.ref, {
          activeParcelsCount: Math.max(0, cur + params.stationCountDelta),
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-fatal counter update
    }
  }
}

export function getOfflineScanQueue(): OfflineScanQueueItem[] {
  try {
    const raw = localStorage.getItem(OFFLINE_SCAN_QUEUE_KEY);
    return raw ? (JSON.parse(raw) as OfflineScanQueueItem[]) : [];
  } catch {
    return [];
  }
}

export function enqueueOfflineScan(
  item: Omit<OfflineScanQueueItem, 'localId' | 'syncStatus' | 'queuedAtMs'>
): OfflineScanQueueItem[] {
  const queue = getOfflineScanQueue();
  const next: OfflineScanQueueItem[] = [
    ...queue,
    {
      ...item,
      localId: `off_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      syncStatus: 'pending',
      queuedAtMs: Date.now(),
    },
  ];
  try {
    localStorage.setItem(OFFLINE_SCAN_QUEUE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
  return next;
}

export async function syncOfflineScanQueue(): Promise<{ synced: number; failed: number }> {
  const queue = getOfflineScanQueue();
  if (queue.length === 0) return { synced: 0, failed: 0 };

  let synced = 0;
  const remaining: OfflineScanQueueItem[] = [];

  for (const item of queue) {
    try {
      const ship = await getShipmentById(item.shipmentId);
      if (!ship) throw new Error('Shipment not found');
      await recordShipmentCustodyTransfer({
        shipment: ship,
        handoverType: item.handoverType,
        scanMethod: item.scanMethod,
        nextStatus: item.handoverType === 'courier_to_station' ? 'at_pickup_station' : 'in_transit',
        newCustodyType: item.handoverType === 'courier_to_station' ? 'station' : 'courier',
        toUid: item.scannerUid,
        toName: item.scannerName,
        locationLabel: item.locationLabel,
        county: ship.destinationCounty,
        actorUid: item.scannerUid,
        actorName: item.scannerName,
        actorRole: 'courier',
      });
      synced += 1;
    } catch (err) {
      remaining.push({
        ...item,
        syncStatus: 'failed',
        errorMessage: err instanceof Error ? err.message : 'Sync failed',
      });
    }
  }

  try {
    localStorage.setItem(OFFLINE_SCAN_QUEUE_KEY, JSON.stringify(remaining));
  } catch {
    // ignore
  }
  return { synced, failed: remaining.length };
}

// ---------------------------------------------------------------------------
// 6. STRICTLY REAL DEVICE GEOLOCATION TRACKING (NEVER SYNTHETIC OR DEFAULTED)
// ---------------------------------------------------------------------------
export async function captureCurrentBrowserCoordinates(): Promise<{
  lat: number;
  lng: number;
  accuracyMeters: number;
  speedMps: number | null;
  headingDeg: number | null;
}> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    throw new Error('Browser Geolocation hardware API is unavailable on this device.');
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude);
        const lng = Number(pos.coords.longitude);
        const accuracyMeters = Number(pos.coords.accuracy || 0);
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          (lat === 0 && lng === 0) ||
          lat < -90 ||
          lat > 90 ||
          lng < -180 ||
          lng > 180
        ) {
          reject(new Error('Device returned invalid GPS coordinates.'));
          return;
        }
        resolve({
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
          accuracyMeters: Math.max(0, Math.round(accuracyMeters)),
          speedMps: typeof pos.coords.speed === 'number' && Number.isFinite(pos.coords.speed) ? pos.coords.speed : null,
          headingDeg: typeof pos.coords.heading === 'number' && Number.isFinite(pos.coords.heading) ? pos.coords.heading : null,
        });
      },
      (err) => {
        reject(
          new Error(
            err.code === 1
              ? 'Location permission denied. Enable GPS location access to check in real coordinates.'
              : 'Unable to acquire device GPS fix. Ensure GPS/location services are turned on.'
          )
        );
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  });
}

export async function submitRealDeviceGpsCheckin(params: {
  user: User;
  shipment: Shipment;
  courierId?: string;
}): Promise<GpsTrackingRecord> {
  const coords = await captureCurrentBrowserCoordinates();
  const idToken = await params.user.getIdToken();
  const recordedAtMs = Date.now();

  // Validate against server guard first
  const res = await fetch('/api/logistics/gps/checkin', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      shipmentId: params.shipment.id,
      trackingNumber: params.shipment.trackingNumber,
      lat: coords.lat,
      lng: coords.lng,
      accuracyMeters: coords.accuracyMeters,
      speedMps: coords.speedMps,
      headingDeg: coords.headingDeg,
      source: 'device_geolocation',
    }),
  });
  if (!res.ok) {
    const errJson = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(errJson.message || 'Server rejected GPS check-in.');
  }

  const recordRef = doc(collection(db, 'gps_tracking_records'));
  const payload: Omit<GpsTrackingRecord, 'id'> = {
    shipmentId: params.shipment.id,
    trackingNumber: params.shipment.trackingNumber,
    courierUid: params.user.uid,
    companyId: params.shipment.assignedCompanyId || null,
    customerId: params.shipment.customerId,
    sellerId: params.shipment.sellerId,
    lat: coords.lat,
    lng: coords.lng,
    accuracyMeters: coords.accuracyMeters,
    speedMps: coords.speedMps,
    headingDeg: coords.headingDeg,
    source: 'device_geolocation',
    recordedAtMs,
    createdAt: serverTimestamp(),
  };

  const batch = writeBatch(db);
  batch.set(recordRef, payload);

  if (params.courierId) {
    batch.update(doc(db, 'couriers', params.courierId), {
      lastGpsLat: coords.lat,
      lastGpsLng: coords.lng,
      lastGpsAccuracyMeters: coords.accuracyMeters,
      lastGpsAtMs: recordedAtMs,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return { id: recordRef.id, ...payload };
}

// ---------------------------------------------------------------------------
// 7. Server-Hashed OTP Verification, POD Upload, Exceptions & Settlements
// ---------------------------------------------------------------------------
export async function issueDeliveryOtp(params: {
  user: User;
  shipment: Shipment;
  verificationType: DeliveryVerification['verificationType'];
}): Promise<{ tokenId: string; codeMasked: string; expiresAtMs: number; previewCode: string }> {
  if (!params.shipment.paymentVerified || !params.shipment.releasedForFulfilment) {
    throw new Error('Cannot issue delivery OTP before payment is verified.');
  }
  const idToken = await params.user.getIdToken();
  const apiTokenType = params.verificationType === 'station_collection_otp' ? 'collection_otp' : 'delivery_otp';

  const res = await fetch('/api/logistics/otp/issue', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      shipmentId: params.shipment.id,
      trackingNumber: params.shipment.trackingNumber,
      tokenType: apiTokenType,
      buyerUid: params.shipment.customerId,
    }),
  });
  const json = (await res.json()) as {
    ok?: boolean;
    tokenId?: string;
    codeMasked?: string;
    expiresAtMs?: number;
    previewCode?: string;
    message?: string;
  };
  if (!res.ok || !json.ok || !json.tokenId || !json.previewCode) {
    throw new Error(json.message || 'Could not issue verification OTP.');
  }

  const verId = `${params.shipment.id}_${params.verificationType}`;
  const batch = writeBatch(db);
  batch.set(
    doc(db, 'delivery_verifications', verId),
    {
      shipmentId: params.shipment.id,
      trackingNumber: params.shipment.trackingNumber,
      customerId: params.shipment.customerId,
      sellerId: params.shipment.sellerId,
      verificationType: params.verificationType,
      codeMasked: json.codeMasked || '******',
      expiresAtMs: json.expiresAtMs || Date.now() + 900_000,
      attempts: 0,
      maxAttempts: 5,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<DeliveryVerification, 'id'>,
    { merge: true }
  );

  batch.update(doc(db, 'shipments', params.shipment.id), {
    ...(params.verificationType === 'delivery_otp'
      ? { deliveryOtpStatus: 'issued' }
      : { collectionOtpStatus: 'issued' }),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(collection(db, 'logistics_notifications')), {
    recipientUid: params.shipment.customerId,
    shipmentId: params.shipment.id,
    companyId: params.shipment.assignedCompanyId,
    channel: 'in_app',
    title: `${params.verificationType === 'station_collection_otp' ? 'Collection' : 'Delivery'} OTP Issued: ${json.previewCode}`,
    body: `Present OTP ${json.previewCode} for shipment ${params.shipment.trackingNumber}. Single-use, expires in 15 mins.`,
    link: `/shipments/${params.shipment.id}`,
    read: false,
    createdAt: serverTimestamp(),
  } satisfies Omit<LogisticsNotification, 'id'>);

  await batch.commit();
  return {
    tokenId: json.tokenId,
    codeMasked: json.codeMasked || '******',
    expiresAtMs: json.expiresAtMs || Date.now() + 900_000,
    previewCode: json.previewCode,
  };
}

export async function verifyDeliveryOtp(params: {
  user: User;
  shipment: Shipment;
  verificationType: DeliveryVerification['verificationType'];
  code: string;
  verifierName: string;
  verifierRole: string;
}): Promise<{ verifiedAtMs: number }> {
  if (!params.shipment.paymentVerified || !params.shipment.releasedForFulfilment) {
    throw new Error('Payment Pending: Cannot verify delivery until payment is confirmed.');
  }

  const idToken = await params.user.getIdToken();
  const apiTokenType = params.verificationType === 'station_collection_otp' ? 'collection_otp' : 'delivery_otp';

  const res = await fetch('/api/logistics/otp/verify', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      shipmentId: params.shipment.id,
      tokenType: apiTokenType,
      code: params.code.trim(),
    }),
  });
  const json = (await res.json()) as {
    ok?: boolean;
    locked?: boolean;
    verifiedAtMs?: number;
    exceptionType?: LogisticsExceptionType;
    message?: string;
  };

  if (!res.ok || !json.ok) {
    if (json.locked || json.exceptionType === 'otp_failure') {
      await reportOrResolveException({
        mode: 'create',
        shipment: params.shipment,
        exceptionType: 'otp_failure',
        severity: 'high',
        title: `OTP lockout for ${params.shipment.trackingNumber}`,
        description: json.message || 'Exceeded maximum 5 OTP verification attempts.',
        raisedByUid: params.user.uid,
        raisedByRole: params.verifierRole,
        autoDetected: true,
      });
      await updateDoc(doc(db, 'shipments', params.shipment.id), {
        ...(params.verificationType === 'delivery_otp'
          ? { deliveryOtpStatus: 'locked' }
          : { collectionOtpStatus: 'locked' }),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }
    throw new Error(json.message || 'OTP verification failed.');
  }

  const finalStatus: ShipmentLifecycleStatus =
    params.verificationType === 'station_collection_otp' ? 'collected' : 'delivered';
  const parcelCode = generateParcelCode(params.shipment.trackingNumber, 1);
  const verId = `${params.shipment.id}_${params.verificationType}`;

  const batch = writeBatch(db);
  batch.update(doc(db, 'shipments', params.shipment.id), {
    status: finalStatus,
    currentCustodyType: 'buyer',
    currentCustodyHolderUid: params.shipment.customerId,
    ...(params.verificationType === 'delivery_otp'
      ? { deliveryOtpStatus: 'verified' }
      : { collectionOtpStatus: 'verified' }),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'parcels', parcelCode), {
    status: finalStatus,
    currentCustodyUid: params.shipment.customerId,
    updatedAt: serverTimestamp(),
  });

  batch.set(
    doc(db, 'delivery_verifications', verId),
    {
      shipmentId: params.shipment.id,
      trackingNumber: params.shipment.trackingNumber,
      customerId: params.shipment.customerId,
      sellerId: params.shipment.sellerId,
      verificationType: params.verificationType,
      status: 'verified',
      verifiedAtMs: json.verifiedAtMs || Date.now(),
      verifiedByUid: params.user.uid,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  batch.set(doc(collection(db, 'proof_of_delivery')), {
    shipmentId: params.shipment.id,
    trackingNumber: params.shipment.trackingNumber,
    customerId: params.shipment.customerId,
    sellerId: params.shipment.sellerId,
    capturedByUid: params.user.uid,
    uploaderRole: params.verifierRole,
    evidenceType: 'otp_receipt',
    fileUrl: `otp://verified/${verId}`,
    notes: `Verified single-use OTP by ${params.verifierName}`,
    createdAt: serverTimestamp(),
  } satisfies Omit<ProofOfDelivery, 'id'>);

  batch.set(doc(collection(db, 'tracking_events')), {
    shipmentId: params.shipment.id,
    parcelId: parcelCode,
    trackingNumber: params.shipment.trackingNumber,
    customerId: params.shipment.customerId,
    sellerId: params.shipment.sellerId,
    companyId: params.shipment.assignedCompanyId,
    eventType: finalStatus,
    description: `${finalStatus === 'collected' ? 'Pickup station collection' : 'Doorstep delivery'} confirmed by OTP (${params.verifierName}).`,
    locationLabel: params.shipment.pickupStationName || params.shipment.destinationAddress,
    county: params.shipment.destinationCounty,
    actorUid: params.user.uid,
    actorName: params.verifierName,
    actorRole: params.verifierRole,
    createdAt: serverTimestamp(),
  } satisfies Omit<TrackingEvent, 'id'>);

  // Sync suborder status + unlock seller commission
  try {
    batch.update(doc(db, 'suborders', params.shipment.suborderId), {
      status: finalStatus === 'collected' ? 'Picked by Buyer' : 'Delivered',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }

  await batch.commit();
  return { verifiedAtMs: json.verifiedAtMs || Date.now() };
}

export async function uploadProofOfDelivery(params: {
  shipment: Shipment;
  capturedByUid: string;
  uploaderRole: string;
  evidenceType: ProofOfDelivery['evidenceType'];
  fileUrl: string;
  notes?: string;
}): Promise<string> {
  if (!params.shipment.paymentVerified) {
    throw new Error('Cannot upload POD before payment is verified.');
  }
  const ref = doc(collection(db, 'proof_of_delivery'));
  const batch = writeBatch(db);
  batch.set(ref, {
    shipmentId: params.shipment.id,
    trackingNumber: params.shipment.trackingNumber,
    customerId: params.shipment.customerId,
    sellerId: params.shipment.sellerId,
    capturedByUid: params.capturedByUid,
    uploaderRole: params.uploaderRole,
    evidenceType: params.evidenceType,
    fileUrl: params.fileUrl.trim().slice(0, 400),
    ...(params.notes ? { notes: params.notes.trim().slice(0, 300) } : {}),
    createdAt: serverTimestamp(),
  } satisfies Omit<ProofOfDelivery, 'id'>);
  await batch.commit();
  return ref.id;
}

export async function reportOrResolveException(
  params:
    | {
        mode: 'create';
        shipment: Pick<Shipment, 'id' | 'trackingNumber' | 'assignedCompanyId' | 'customerId' | 'sellerId'>;
        exceptionType: LogisticsExceptionType;
        severity: DeliveryException['severity'];
        title: string;
        description: string;
        raisedByUid: string;
        raisedByRole: string;
        autoDetected?: boolean;
      }
    | {
        mode: 'update';
        exceptionId: string;
        status: DeliveryException['status'];
        resolutionNotes?: string;
        resolvedByUid: string;
      }
): Promise<string> {
  if (params.mode === 'create') {
    const ref = doc(collection(db, 'delivery_exceptions'));
    const batch = writeBatch(db);
    batch.set(ref, {
      shipmentId: params.shipment.id,
      trackingNumber: params.shipment.trackingNumber,
      companyId: params.shipment.assignedCompanyId,
      customerId: params.shipment.customerId,
      sellerId: params.shipment.sellerId,
      exceptionType: params.exceptionType,
      severity: params.severity,
      title: params.title.slice(0, 140),
      description: params.description.slice(0, 500),
      autoDetected: Boolean(params.autoDetected),
      raisedByUid: params.raisedByUid,
      raisedByRole: params.raisedByRole,
      status: 'open',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    } satisfies Omit<DeliveryException, 'id'>);
    batch.set(doc(collection(db, 'logistics_audit_logs')), {
      actorUid: params.raisedByUid,
      action: 'delivery_exception_created',
      targetCollection: 'delivery_exceptions',
      targetId: ref.id,
      details: `${params.exceptionType} on ${params.shipment.trackingNumber}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return ref.id;
  }

  await updateDoc(doc(db, 'delivery_exceptions', params.exceptionId), {
    status: params.status,
    ...(params.resolutionNotes ? { resolutionNotes: params.resolutionNotes.slice(0, 400) } : {}),
    resolvedByUid: params.resolvedByUid,
    updatedAt: serverTimestamp(),
  });
  return params.exceptionId;
}

export async function settleLogisticsTransaction(params: {
  txIds: string[];
  adminUid: string;
  settlementRef: string;
  nextStatus: 'eligible' | 'settled' | 'disputed' | 'reversed';
}): Promise<void> {
  if (params.txIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of params.txIds.slice(0, 200)) {
    batch.update(doc(db, 'logistics_transactions', id), {
      status: params.nextStatus,
      ...(params.nextStatus === 'eligible' ? { eligibleForSettlement: true } : {}),
      ...(params.nextStatus === 'settled' ? { eligibleForSettlement: true, settlementRef: params.settlementRef } : {}),
      updatedAt: serverTimestamp(),
    });
  }
  batch.set(doc(collection(db, 'logistics_audit_logs')), {
    actorUid: params.adminUid,
    action: `logistics_tx_${params.nextStatus}`,
    targetCollection: 'logistics_transactions',
    targetId: params.txIds[0],
    details: `Updated ${params.txIds.length} transaction(s) -> ${params.nextStatus} (${params.settlementRef})`,
    createdAt: serverTimestamp(),
  });
  await batch.commit();
}

export async function getShipmentById(shipmentId: string): Promise<Shipment | null> {
  const snap = await getDoc(doc(db, 'shipments', shipmentId));
  return snap.exists() ? ({ id: snap.id, ...(snap.data() as Omit<Shipment, 'id'>) } as Shipment) : null;
}

export async function getShipmentDossierData(shipmentId: string): Promise<{
  shipment: Shipment | null;
  items: ShipmentItem[];
  parcels: Parcel[];
  trackingEvents: TrackingEvent[];
  custodyEvents: ParcelCustodyEvent[];
  gpsRecords: GpsTrackingRecord[];
  verifications: DeliveryVerification[];
  proofs: ProofOfDelivery[];
  exceptions: DeliveryException[];
}> {
  const shipment = await getShipmentById(shipmentId);
  if (!shipment) {
    return {
      shipment: null,
      items: [],
      parcels: [],
      trackingEvents: [],
      custodyEvents: [],
      gpsRecords: [],
      verifications: [],
      proofs: [],
      exceptions: [],
    };
  }

  const [itemsS, parcelsS, eventsS, custodyS, gpsS, verS, podS, excS] = await Promise.all([
    getDocs(query(collection(db, 'shipment_items'), where('shipmentId', '==', shipmentId), limit(100))).catch(() => null),
    getDocs(query(collection(db, 'parcels'), where('shipmentId', '==', shipmentId), limit(50))).catch(() => null),
    getDocs(
      query(collection(db, 'tracking_events'), where('shipmentId', '==', shipmentId), orderBy('createdAt', 'desc'), limit(100))
    ).catch(() => null),
    getDocs(
      query(
        collection(db, 'parcel_custody_events'),
        where('shipmentId', '==', shipmentId),
        orderBy('createdAt', 'desc'),
        limit(100)
      )
    ).catch(() => null),
    getDocs(
      query(
        collection(db, 'gps_tracking_records'),
        where('shipmentId', '==', shipmentId),
        orderBy('recordedAtMs', 'desc'),
        limit(50)
      )
    ).catch(() => null),
    getDocs(query(collection(db, 'delivery_verifications'), where('shipmentId', '==', shipmentId), limit(20))).catch(() => null),
    getDocs(query(collection(db, 'proof_of_delivery'), where('shipmentId', '==', shipmentId), limit(50))).catch(() => null),
    getDocs(query(collection(db, 'delivery_exceptions'), where('shipmentId', '==', shipmentId), limit(50))).catch(() => null),
  ]);

  const mapSnap = <T extends { id: string }>(s: { docs: Array<{ id: string; data: () => unknown }> } | null): T[] =>
    s ? s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T) : [];

  // Strict hardware GPS filter even on read
  const gpsRecords = mapSnap<GpsTrackingRecord>(gpsS).filter(
    (g) =>
      g.source === 'device_geolocation' &&
      typeof g.lat === 'number' &&
      typeof g.lng === 'number' &&
      Number.isFinite(g.lat) &&
      Number.isFinite(g.lng) &&
      !(g.lat === 0 && g.lng === 0)
  );

  return {
    shipment,
    items: mapSnap<ShipmentItem>(itemsS),
    parcels: mapSnap<Parcel>(parcelsS),
    trackingEvents: mapSnap<TrackingEvent>(eventsS),
    custodyEvents: mapSnap<ParcelCustodyEvent>(custodyS),
    gpsRecords,
    verifications: mapSnap<DeliveryVerification>(verS),
    proofs: mapSnap<ProofOfDelivery>(podS),
    exceptions: mapSnap<DeliveryException>(excS),
  };
}

// ---------------------------------------------------------------------------
// 11. Admin-Gated Partner Applications (Non-admins apply; Admins register)
// ---------------------------------------------------------------------------
export async function submitPartnerApplication(params: {
  applicantUid: string;
  applicantEmail: string;
  applicantName: string;
  category: PartnerApplicationCategory;
  orgType: PartnerApplication['orgType'];
  businessName: string;
  phone: string;
  county: string;
  town: string;
  address: string;
  description: string;
  registrationNumber?: string;
  taxPin?: string;
  licenseNumber?: string;
  vehicleType?: VehicleKind;
  vehiclePlate?: string;
  nationalIdLast4?: string;
  payoutMethod?: 'mpesa' | 'bank';
  payoutAccountMasked?: string;
  capacityParcelsPerDay?: number;
  serviceCounties?: string[];
  serviceTowns?: string[];
  stationFeeKES?: number;
  storageRacksCount?: number;
  hasSecurePhysicalStore?: boolean;
  physicalStoreAddress?: string;
  operatingHours?: string;
  storeSecurityNotes?: string;
  documentUrls?: string[];
}): Promise<{ applicationId: string }> {
  const ref = doc(collection(db, 'partner_applications'));
  const cleanStr = (v?: string, max = 180) => (v || '').trim().slice(0, max);

  await setDoc(ref, {
    applicantUid: params.applicantUid,
    applicantEmail: cleanStr(params.applicantEmail, 200),
    applicantName: cleanStr(params.applicantName, 120) || 'Applicant',
    category: params.category,
    orgType: params.orgType,
    businessName: cleanStr(params.businessName, 160),
    phone: cleanStr(params.phone, 24),
    county: cleanStr(params.county, 60),
    town: cleanStr(params.town, 80),
    address: cleanStr(params.address, 260),
    description: cleanStr(params.description, 1000),
    ...(params.registrationNumber ? { registrationNumber: cleanStr(params.registrationNumber, 80) } : {}),
    ...(params.taxPin ? { taxPin: cleanStr(params.taxPin, 40) } : {}),
    ...(params.licenseNumber ? { licenseNumber: cleanStr(params.licenseNumber, 80) } : {}),
    ...(params.vehicleType ? { vehicleType: params.vehicleType } : {}),
    ...(params.vehiclePlate ? { vehiclePlate: cleanStr(params.vehiclePlate, 24).toUpperCase() } : {}),
    ...(params.nationalIdLast4 ? { nationalIdLast4: cleanStr(params.nationalIdLast4, 8) } : {}),
    ...(params.payoutMethod ? { payoutMethod: params.payoutMethod } : {}),
    ...(params.payoutAccountMasked ? { payoutAccountMasked: cleanStr(params.payoutAccountMasked, 60) } : {}),
    ...(typeof params.capacityParcelsPerDay === 'number'
      ? { capacityParcelsPerDay: Math.max(1, Math.min(100000, Math.round(params.capacityParcelsPerDay))) }
      : {}),
    ...(params.serviceCounties?.length ? { serviceCounties: params.serviceCounties.slice(0, 47) } : {}),
    ...(params.serviceTowns?.length ? { serviceTowns: params.serviceTowns.slice(0, 60) } : {}),
    ...(typeof params.stationFeeKES === 'number'
      ? { stationFeeKES: Math.max(0, Math.min(50000, Math.round(params.stationFeeKES))) }
      : {}),
    ...(typeof params.storageRacksCount === 'number'
      ? { storageRacksCount: Math.max(1, Math.min(5000, Math.round(params.storageRacksCount))) }
      : {}),
    ...(typeof params.hasSecurePhysicalStore === 'boolean'
      ? { hasSecurePhysicalStore: params.hasSecurePhysicalStore }
      : {}),
    ...(params.physicalStoreAddress
      ? { physicalStoreAddress: cleanStr(params.physicalStoreAddress, 260) }
      : {}),
    ...(params.operatingHours
      ? { operatingHours: cleanStr(params.operatingHours, 120) }
      : {}),
    ...(params.storeSecurityNotes
      ? { storeSecurityNotes: cleanStr(params.storeSecurityNotes, 500) }
      : {}),
    documentUrls: (params.documentUrls || []).slice(0, 12),
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Best-effort admin notification aligned with isValidAdminNotification
  try {
    const label =
      params.category === 'seller'
        ? 'Seller'
        : params.category === 'courier'
          ? 'Courier'
          : params.category === 'pickup_store'
            ? 'Pick Up Store'
            : 'Logistics Partner';
    await setDoc(doc(collection(db, 'adminNotifications')), {
      actorId: params.applicantUid,
      actorName: cleanStr(params.applicantName || params.businessName, 120) || 'Applicant',
      entityType: params.category === 'seller' ? 'seller' : params.category === 'courier' ? 'courier' : 'logistics',
      entityId: ref.id,
      title: `New ${label} Application`.slice(0, 140),
      body: `${cleanStr(params.businessName, 120)} (${cleanStr(params.county, 60)}) submitted a partner application for admin registration.`.slice(0, 500),
      link: '/admin?tab=partner_applications',
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal if notification write fails
  }

  return { applicationId: ref.id };
}

function toSafeSlug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64) || 'partner';
}

export async function approveAndRegisterPartnerApplication(params: {
  app: PartnerApplication;
  adminUid: string;
  adminNotes?: string;
}): Promise<{ entityId: string }> {
  const { app, adminUid, adminNotes } = params;
  const batch = writeBatch(db);
  let entityId = app.applicantUid;

  if (app.category === 'seller') {
    const accountType =
      app.orgType === 'seller_brand'
        ? 'brand'
        : app.orgType === 'seller_company'
          ? 'company'
          : 'seller';
    const slug = `${toSafeSlug(app.businessName)}-${app.applicantUid.slice(0, 4)}`;
    const safeDesc = (app.description || '').trim().length >= 5
      ? app.description.trim().slice(0, 1000)
      : `Verified seller in ${app.county}`;
    const safePhone = (app.phone || '').trim().slice(0, 20);
    const safeIdRef = (app.registrationNumber || app.nationalIdLast4 || 'Verified by Admin').trim().slice(0, 120);
    const safePayoutMask = (app.payoutAccountMasked || 'Pending setup').trim().length >= 4
      ? (app.payoutAccountMasked || 'Pending setup').trim().slice(0, 80)
      : 'Pending setup';
    const safeLocation = `${app.town}, ${app.county}`.slice(0, 120);
    const safeStoreName = app.businessName.trim().slice(0, 120);
    batch.set(doc(db, 'sellers', app.applicantUid), {
      ownerId: app.applicantUid,
      accountType,
      fullName: (app.applicantName || safeStoreName).trim().slice(0, 120),
      storeName: safeStoreName,
      slug,
      email: app.applicantEmail.trim().slice(0, 200),
      phone: safePhone,
      description: safeDesc,
      location: safeLocation,
      idDocumentRef: safeIdRef.length >= 3 ? safeIdRef : 'Verified by Admin',
      documentUrls: (app.documentUrls || []).slice(0, 12),
      photoUrls: [],
      documentReviewStatus: (app.documentUrls || []).length > 0 ? 'approved' : 'none',
      verificationStatus: 'verified',
      payoutMethod: app.payoutMethod || 'mpesa',
      payoutAccountMasked: safePayoutMask,
      agreedPolicy: true,
      status: 'approved',
      verified: true,
      isOfficial: accountType === 'brand',
      staffUids: [app.applicantUid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'stores', app.applicantUid), {
      ownerId: app.applicantUid,
      accountType,
      storeName: safeStoreName,
      slug,
      description: safeDesc,
      location: safeLocation,
      verified: true,
      isOfficial: accountType === 'brand',
      ratingAvg: 4.8,
      status: 'approved',
      staffUids: [app.applicantUid],
      updatedAt: serverTimestamp(),
    });
  } else if (app.category === 'courier') {
    entityId = app.applicantUid;
    batch.set(doc(db, 'couriers', app.applicantUid), {
      userId: app.applicantUid,
      fullName: app.applicantName || app.businessName,
      phone: app.phone,
      vehicleType: app.vehicleType || 'boda',
      vehiclePlate: app.vehiclePlate || 'PENDING',
      county: app.county,
      town: app.town,
      licenseNumber: app.licenseNumber || '',
      nationalIdLast4: app.nationalIdLast4 || '',
      online: false,
      verified: true,
      status: 'approved',
      completedDeliveries: 0,
      ratingAvg: 5,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else if (app.category === 'pickup_store' || app.orgType === 'pickup_station_operator') {
    const stationRef = doc(collection(db, 'pickup_stations'));
    entityId = stationRef.id;
    const stationCode = `ST-${app.county.slice(0, 3).toUpperCase()}-${stationRef.id.slice(0, 4).toUpperCase()}`;
    batch.set(stationRef, {
      ownerUid: app.applicantUid,
      companyId: DEFAULT_ADBAY_COMPANY.id,
      stationCode,
      name: app.businessName,
      county: app.county,
      town: app.town,
      address: app.physicalStoreAddress || app.address || `${app.town}, ${app.county}`,
      phone: app.phone,
      ...(app.operatingHours ? { operatingHours: app.operatingHours.trim().slice(0, 120) } : {}),
      securityVerified: Boolean(app.hasSecurePhysicalStore),
      feeKES: Math.max(0, Math.round(app.stationFeeKES || 0)),
      handlingFeeKES: 0,
      capacityParcels: Math.max(10, (app.storageRacksCount || 10) * 10),
      activeParcelsCount: 0,
      active: true,
      status: 'approved',
      staffUids: [app.applicantUid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    const compRef = doc(collection(db, 'logistics_companies'));
    entityId = compRef.id;
    batch.set(compRef, {
      ownerUid: app.applicantUid,
      companyType: app.orgType === 'courier_company' ? 'courier_company' : 'logistics_company',
      companyName: app.businessName,
      slug: `${toSafeSlug(app.businessName)}-${compRef.id.slice(0, 4)}`,
      registrationNumber: app.registrationNumber || '',
      taxPin: app.taxPin || '',
      businessAddress: app.address || `${app.town}, ${app.county}`,
      county: app.county,
      town: app.town,
      contactName: app.applicantName,
      phone: app.phone,
      description: app.description || `Approved logistics partner in ${app.county}`,
      capacityParcelsPerDay: app.capacityParcelsPerDay || 100,
      serviceCounties: app.serviceCounties?.length ? app.serviceCounties : [app.county],
      serviceTowns: app.serviceTowns?.length ? app.serviceTowns : [app.town],
      deliveryCapabilities:
        app.orgType === 'courier_company'
          ? ['home_delivery', 'office_delivery', 'pickup_station', 'seller_direct']
          : ['home_delivery', 'office_delivery', 'pickup_station', 'intercounty_hub'],
      settlementMethod: app.payoutMethod || 'mpesa',
      settlementAccountMasked: app.payoutAccountMasked || 'Pending verification',
      documentUrls: app.documentUrls || [],
      verified: true,
      isOfficial: false,
      status: 'approved',
      ratingAvg: 5,
      onTimeRate: 100,
      staffUids: [app.applicantUid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'partner_applications', app.id), {
    status: 'approved',
    reviewedByUid: adminUid,
    registeredEntityId: entityId,
    ...(adminNotes ? { adminNotes: adminNotes.trim().slice(0, 500) } : {}),
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return { entityId };
}

export async function rejectPartnerApplication(params: {
  applicationId: string;
  adminUid: string;
  adminNotes?: string;
}): Promise<void> {
  await updateDoc(doc(db, 'partner_applications', params.applicationId), {
    status: 'rejected',
    reviewedByUid: params.adminUid,
    ...(params.adminNotes ? { adminNotes: params.adminNotes.trim().slice(0, 500) } : {}),
    updatedAt: serverTimestamp(),
  });
}

