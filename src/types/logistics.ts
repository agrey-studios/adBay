import type { DeliveryStatus, HandlingTag, SuborderStatus, VehicleKind } from './marketplace.ts';

export type DeliveryMethodCode =
  | 'home_delivery'
  | 'office_delivery'
  | 'pickup_station'
  | 'seller_direct'
  | 'intercounty_hub';

export type DeliverySpeedTier = 'standard' | 'next_day' | 'same_day' | 'express';

export type DeliveryZoneTier = 'urban' | 'peri_urban' | 'upcountry' | 'remote';

export type FulfilmentMode =
  | 'adbay_managed'
  | 'seller_managed'
  | 'third_party_logistics'
  | 'independent_courier';

export type PartnerOrgType =
  | 'adbay_internal'
  | 'logistics_company'
  | 'courier_company'
  | 'independent_courier'
  | 'pickup_station_operator';

export type PartnerStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended';

export type OrgStaffRole =
  | 'org_admin'
  | 'operations_manager'
  | 'branch_manager'
  | 'dispatch_officer'
  | 'warehouse_officer'
  | 'fleet_manager'
  | 'driver_rider'
  | 'finance_officer'
  | 'station_manager'
  | 'station_clerk';

export type OrgPermission =
  | 'org:overview'
  | 'org:shipments'
  | 'org:dispatch'
  | 'org:branches'
  | 'org:hubs'
  | 'org:staff'
  | 'org:drivers'
  | 'org:vehicles'
  | 'org:service_areas'
  | 'org:rates'
  | 'org:gps'
  | 'org:settlements'
  | 'org:reports'
  | 'org:settings'
  | 'station:receiving'
  | 'station:inventory'
  | 'station:collection'
  | 'driver:tasks'
  | 'driver:scan'
  | 'driver:earnings';

// 1. logistics_companies
export interface LogisticsCompany {
  id: string;
  ownerUid: string;
  companyType: 'adbay_internal' | 'logistics_company' | 'courier_company';
  companyName: string;
  slug: string;
  registrationNumber: string;
  taxPin?: string;
  businessAddress: string;
  county: string;
  town: string;
  contactName: string;
  email: string;
  phone: string;
  logoUrl?: string;
  description: string;
  capacityParcelsPerDay: number;
  deliveryCapabilities: DeliveryMethodCode[];
  serviceCounties: string[];
  serviceTowns: string[];
  fleetSummary?: string;
  licenseRef?: string;
  insuranceRef?: string;
  settlementMethod: 'mpesa' | 'bank';
  settlementAccountMasked: string;
  status: PartnerStatus;
  verified: boolean;
  isOfficial?: boolean;
  successRatePercent: number;
  avgDeliveryHours: number;
  completedShipmentsCount?: number;
  activeShipmentsCount?: number;
  staffUids: string[];
  pendingChangesNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 2. logistics_branches (branches & sorting hubs)
export interface LogisticsBranch {
  id: string;
  companyId: string;
  companyName: string;
  ownerUid?: string;
  name: string;
  code: string;
  branchType: 'branch' | 'sorting_hub';
  county: string;
  town: string;
  address: string;
  phone?: string;
  lat: number;
  lng: number;
  capacityParcels: number;
  activeLoadCount: number;
  operatingHours: string;
  managerUid?: string;
  isMainIntercountyHub: boolean;
  staffUids: string[];
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 3. logistics_staff
export interface LogisticsStaff {
  id: string;
  companyId: string;
  companyName: string;
  companyType: LogisticsCompany['companyType'];
  ownerUid: string;
  memberEmail: string;
  memberName: string;
  memberUid?: string;
  roleId: OrgStaffRole;
  roleLabel: string;
  permissions: OrgPermission[];
  assignedBranchIds?: string[];
  assignedStationIds?: string[];
  status: 'active' | 'invited' | 'suspended' | 'revoked';
  invitedByUid: string;
  invitedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 4. couriers
export interface Courier {
  id: string;
  userId: string;
  companyId?: string | null;
  companyName?: string;
  courierType: 'independent' | 'company_driver';
  fullName: string;
  phone: string;
  photoUrl?: string;
  nationalIdLast4?: string;
  licenseNumber?: string;
  vehicleType: VehicleKind;
  vehiclePlate?: string;
  homeCounty: string;
  homeTown: string;
  online: boolean;
  availability: 'online' | 'busy' | 'offline';
  status: PartnerStatus;
  lastGpsLat?: number;
  lastGpsLng?: number;
  lastGpsAccuracyMeters?: number;
  lastGpsAtMs?: number;
  completedJobsCount: number;
  ratingAvg: number;
  staffUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type VerificationDocType =
  | 'certificate_of_incorporation'
  | 'business_permit'
  | 'insurance_cover'
  | 'ntsa_license'
  | 'national_id'
  | 'driving_license'
  | 'station_lease'
  | 'tax_pin';

// 5. courier_documents
export interface CourierDocument {
  id: string;
  userId: string;
  courierId?: string;
  companyId?: string;
  stationId?: string;
  docType: VerificationDocType;
  label: string;
  fileUrl: string;
  status: 'awaiting_review' | 'approved' | 'rejected';
  reviewNote?: string;
  reviewedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 6. pickup_stations
export interface PickupStation {
  id: string;
  companyId?: string | null;
  companyName: string;
  ownerUid: string;
  isIndependent: boolean;
  name: string;
  stationCode: string;
  logoUrl?: string;
  county: string;
  town: string;
  areaNote?: string;
  address: string;
  lat: number;
  lng: number;
  operatingHours: string;
  feeKES: number;
  handlingFeeKES: number;
  capacityParcels: number;
  activeParcelsCount: number;
  storageRacksCount: number;
  managerUid?: string;
  managerName?: string;
  staffUids: string[];
  status: 'pending' | 'approved' | 'suspended';
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 7. pickup_station_staff
export interface PickupStationStaff {
  id: string;
  stationId: string;
  stationName: string;
  companyId?: string | null;
  ownerUid: string;
  memberEmail: string;
  memberName: string;
  memberUid?: string;
  roleId: 'station_manager' | 'station_clerk';
  roleLabel: string;
  permissions: OrgPermission[];
  status: 'active' | 'invited' | 'suspended' | 'revoked';
  invitedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 8. delivery_zones
export interface DeliveryZone {
  id: string;
  name: string;
  county: string;
  towns: string[];
  tier: DeliveryZoneTier;
  remoteSurchargeKES: number;
  centroidLat: number;
  centroidLng: number;
  active: boolean;
  updatedAt?: unknown;
}

// 9. delivery_methods
export interface DeliveryMethodConfig {
  id: string;
  code: DeliveryMethodCode;
  name: string;
  description: string;
  supportsStationSelection: boolean;
  supportsSellerDirect: boolean;
  speedTiers: DeliverySpeedTier[];
  active: boolean;
  sortOrder: number;
  updatedAt?: unknown;
}

// 10. delivery_rates
export interface DeliveryRate {
  id: string;
  companyId: string;
  companyName: string;
  ownerUid?: string;
  name: string;
  deliveryMethodCode: DeliveryMethodCode;
  speedTier: DeliverySpeedTier;
  originCounty: string;
  destinationCounty: string;
  zoneTier: 'all' | DeliveryZoneTier;
  baseFeeKES: number;
  perKgFeeKES: number;
  perKmFeeKES: number;
  volumetricDivisor: number;
  stationHandlingFeeKES: number;
  remoteSurchargeKES: number;
  fragileSurchargeKES: number;
  courierPayoutPercent: number;
  platformCommissionPercent: number;
  estimatedHoursMin: number;
  estimatedHoursMax: number;
  minWeightKg: number;
  maxWeightKg: number;
  active: boolean;
  staffUids?: string[];
  updatedAt?: unknown;
}

export type OrchestrationMode = 'auto' | 'manual' | 'auto_admin_override';

export type ShipmentLifecycleStatus =
  | 'awaiting_payment'
  | 'pending_seller_prep'
  | 'ready_for_dispatch'
  | 'assigned'
  | 'picked_up'
  | 'at_origin_hub'
  | 'in_transit'
  | 'intercounty_transfer'
  | 'at_destination_hub'
  | 'out_for_delivery'
  | 'at_pickup_station'
  | 'ready_for_collection'
  | 'delivered'
  | 'collected'
  | 'failed_delivery'
  | 'returned'
  | 'expired'
  | 'damaged'
  | 'lost'
  | 'exception'
  | 'cancelled';

// 11. shipments (Strict Zero-PII & Strict Payment-Before-Fulfilment Gate)
export interface Shipment {
  id: string;
  trackingNumber: string;
  barcodeValue: string;
  qrPayload: string;
  parentOrderId: string;
  orderNumber: string;
  suborderId: string;
  customerId: string;
  sellerId: string;
  sellerName: string;
  originCounty: string;
  originTown: string;
  originAddress: string;
  destinationCounty: string;
  destinationTown: string;
  destinationAddress: string;
  zoneTier: DeliveryZoneTier;
  distanceKm: number;
  pickupStationId?: string | null;
  pickupStationName?: string;
  pickupStationCode?: string;
  fulfilmentMode: FulfilmentMode;
  deliveryMethodCode: DeliveryMethodCode;
  speedTier: DeliverySpeedTier;
  orchestrationMode: OrchestrationMode;
  assignedCompanyId: string;
  assignedCompanyName: string;
  assignedCourierUid?: string | null;
  assignedCourierName?: string;
  vehicleType?: VehicleKind;
  vehiclePlate?: string;
  weightKg: number;
  chargeableWeightKg: number;
  dimensionsCm: string;
  parcelCount: number;
  subtotalKES: number;
  shippingChargeKES: number;
  carrierFeeKES: number;
  courierPayoutKES: number;
  stationHandlingFeeKES: number;
  platformLogisticsFeeKES: number;
  paymentVerified: boolean;
  releasedForFulfilment: boolean;
  paymentVerifiedAtMs?: number;
  status: ShipmentLifecycleStatus;
  legacySuborderStatus?: SuborderStatus;
  legacyDeliveryStatus?: DeliveryStatus;
  allocationScore?: number;
  allocationReason?: string;
  currentCustodyType: 'seller' | 'courier' | 'hub' | 'station' | 'buyer';
  currentCustodyHolderUid?: string;
  currentLocationLabel: string;
  storageBinCode?: string;
  slaDispatchDeadlineMs: number;
  slaDeliveryDeadlineMs: number;
  collectionExpiresAtMs?: number;
  deliveryOtpStatus: 'none' | 'issued' | 'verified' | 'locked' | 'expired';
  collectionOtpStatus: 'none' | 'issued' | 'verified' | 'locked' | 'expired';
  buyerConfirmedAt?: unknown;
  staffUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 12. shipment_items
export interface ShipmentItem {
  id: string;
  shipmentId: string;
  parentOrderId: string;
  suborderId: string;
  sellerId: string;
  customerId: string;
  productId: string;
  name: string;
  sku: string;
  quantity: number;
  weightKg: number;
  handlingTags?: HandlingTag[];
  fragile: boolean;
  createdAt?: unknown;
}

// 13. parcels
export interface Parcel {
  id: string;
  parcelCode: string;
  shipmentId: string;
  trackingNumber: string;
  parentOrderId: string;
  sellerId: string;
  customerId: string;
  weightKg: number;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  handlingTags: HandlingTag[];
  fragile: boolean;
  barcodeValue: string;
  qrPayload: string;
  storageBinCode?: string;
  assignedCourierUid?: string | null;
  currentCustodyUid?: string;
  status: ShipmentLifecycleStatus;
  staffUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 14. shipment_assignments
export interface ShipmentAssignment {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  sellerId: string;
  companyId: string;
  companyName: string;
  courierUid?: string | null;
  courierName?: string;
  vehicleType?: VehicleKind;
  vehiclePlate?: string;
  allocationMode: OrchestrationMode;
  score: number;
  status: 'offered' | 'accepted' | 'rejected' | 'reassigned' | 'completed' | 'cancelled';
  assignedByUid: string;
  acceptedAtMs?: number;
  rejectedReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TrackingEventType =
  | 'shipment_created'
  | 'payment_verified_released'
  | 'parcel_packed'
  | 'assigned'
  | 'courier_accepted'
  | 'pickup_scanned'
  | 'hub_arrived'
  | 'hub_departed'
  | 'custody_transferred'
  | 'out_for_delivery'
  | 'station_received'
  | 'ready_for_collection'
  | 'otp_issued'
  | 'otp_verified'
  | 'delivered'
  | 'collected'
  | 'exception_raised'
  | 'return_initiated'
  | 'returned'
  | 'cancelled';

// 15. tracking_events
export interface TrackingEvent {
  id: string;
  shipmentId: string;
  parcelId?: string;
  trackingNumber: string;
  customerId: string;
  sellerId: string;
  companyId: string;
  eventType: TrackingEventType;
  description: string;
  locationLabel: string;
  county: string;
  actorUid: string;
  actorName: string;
  actorRole: string;
  createdAt?: unknown;
}

// 16. parcel_custody_events
export interface ParcelCustodyEvent {
  id: string;
  shipmentId: string;
  parcelId: string;
  trackingNumber: string;
  customerId: string;
  sellerId: string;
  fromUid: string;
  fromName: string;
  toUid: string;
  toName: string;
  handoverType:
    | 'seller_to_courier'
    | 'courier_to_hub'
    | 'hub_to_linehaul'
    | 'linehaul_to_hub'
    | 'hub_to_courier'
    | 'courier_to_station'
    | 'station_to_buyer'
    | 'courier_to_buyer'
    | 'return_to_seller';
  scanMethod: 'qr' | 'barcode' | 'otp' | 'manual';
  locationLabel: string;
  actorUid: string;
  createdAt?: unknown;
}

// 17. gps_tracking_records (STRICTLY REAL DEVICE GPS ONLY — NEVER FABRICATED)
export interface GpsTrackingRecord {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  courierUid: string;
  companyId?: string | null;
  customerId: string;
  sellerId: string;
  lat: number;
  lng: number;
  accuracyMeters: number;
  speedMps?: number | null;
  headingDeg?: number | null;
  source: 'device_geolocation';
  recordedAtMs: number;
  createdAt?: unknown;
}

// 18. delivery_verifications
export interface DeliveryVerification {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  customerId: string;
  sellerId: string;
  verificationType: 'delivery_otp' | 'station_collection_otp';
  codeMasked: string;
  codeHash?: string;
  expiresAtMs: number;
  attempts: number;
  maxAttempts: number;
  status: 'active' | 'verified' | 'locked' | 'expired';
  verifiedAtMs?: number;
  verifiedByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 19. proof_of_delivery
export interface ProofOfDelivery {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  customerId: string;
  sellerId: string;
  capturedByUid: string;
  uploaderRole: string;
  evidenceType: 'photo' | 'signature' | 'otp_receipt' | 'damage_photo';
  fileUrl: string;
  notes?: string;
  createdAt?: unknown;
}

export type LogisticsExceptionType =
  | 'seller_fail_dispatch'
  | 'courier_fail_collect'
  | 'lost_parcel'
  | 'damaged_parcel'
  | 'wrong_routing'
  | 'full_station'
  | 'unavailable_customer'
  | 'failed_delivery'
  | 'uncollected_parcel'
  | 'otp_failure'
  | 'network_outage'
  | 'api_failure'
  | 'settlement_dispute';

export type ExceptionSeverity = 'low' | 'medium' | 'high' | 'critical';

// 20. delivery_exceptions
export interface DeliveryException {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  parcelId?: string;
  companyId?: string;
  customerId?: string;
  sellerId?: string;
  exceptionType: LogisticsExceptionType;
  severity: ExceptionSeverity;
  title: string;
  description: string;
  autoDetected: boolean;
  raisedByUid: string;
  raisedByRole: string;
  resolutionNotes?: string;
  resolvedByUid?: string;
  status: 'open' | 'investigating' | 'escalated' | 'resolved' | 'closed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type LogisticsTxType =
  | 'delivery_charge'
  | 'carrier_fee'
  | 'courier_payout'
  | 'station_handling_fee'
  | 'platform_logistics_fee'
  | 'tax_withholding'
  | 'refund_adjustment'
  | 'penalty_deduction';

// 21. logistics_transactions
export interface LogisticsTransaction {
  id: string;
  shipmentId: string;
  trackingNumber: string;
  parentOrderId: string;
  sellerId: string;
  companyId?: string;
  courierUid?: string | null;
  stationId?: string | null;
  recipientUid: string;
  txType: LogisticsTxType;
  grossKES: number;
  feeKES: number;
  taxKES: number;
  netKES: number;
  eligibleForSettlement: boolean;
  settlementRef?: string;
  status: 'held' | 'eligible' | 'settled' | 'disputed' | 'reversed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

// 22. logistics_notifications
export interface LogisticsNotification {
  id: string;
  recipientUid: string;
  shipmentId?: string;
  companyId?: string;
  channel: 'in_app' | 'sms' | 'email';
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt?: unknown;
}

// 23. logistics_audit_logs
export interface LogisticsAuditLog {
  id: string;
  actorUid: string;
  action: string;
  targetCollection: string;
  targetId: string;
  details: string;
  createdAt?: unknown;
}

// 24. logistics_archives
export interface LogisticsArchive {
  id: string;
  backupLabel: string;
  createdByUid: string;
  createdByEmail: string;
  countsByCollection: Record<string, number>;
  collectionsSnapshotJson: string;
  legacyDecommissioned: boolean;
  createdAt?: unknown;
}

export interface OfflineScanQueueItem {
  localId: string;
  parcelId: string;
  shipmentId: string;
  trackingNumber: string;
  handoverType: ParcelCustodyEvent['handoverType'];
  scanMethod: ParcelCustodyEvent['scanMethod'];
  scannedCode: string;
  scannerUid: string;
  scannerName: string;
  locationLabel: string;
  syncStatus: 'pending' | 'syncing' | 'failed';
  queuedAtMs: number;
  errorMessage?: string;
}

export type PartnerApplicationCategory = 'seller' | 'courier' | 'logistics_partner' | 'pickup_store';

export interface PartnerApplication {
  id: string;
  applicantUid: string;
  applicantEmail: string;
  applicantName: string;
  category: PartnerApplicationCategory;
  orgType: Exclude<PartnerOrgType, 'adbay_internal'> | 'seller_individual' | 'seller_company' | 'seller_brand';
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
  status: 'pending' | 'approved' | 'rejected';
  adminNotes?: string;
  reviewedByUid?: string;
  registeredEntityId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

