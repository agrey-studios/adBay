export type UserRole =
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
  | 'customer'
  | (string & {});

export type PortalType = 'seller' | 'logistics';

export type SellerPortalRole =
  | 'owner'
  | 'store_manager'
  | 'product_manager'
  | 'order_manager'
  | 'finance_viewer'
  | 'inventory_catalog'
  | 'order_fulfillment'
  | 'finance_payouts'
  | 'support_comms';

export type SellerPortalPermission =
  | 'seller:overview'
  | 'seller:products'
  | 'seller:inventory'
  | 'seller:orders'
  | 'seller:messages'
  | 'seller:promotions'
  | 'seller:reviews'
  | 'seller:earnings'
  | 'seller:payouts'
  | 'seller:settings'
  | 'seller:documents'
  | 'seller:verification'
  | 'seller:support'
  | 'seller:team';

export type LogisticsPortalRole =
  | 'owner'
  | 'operations_manager'
  | 'dispatcher'
  | 'station_agent'
  | 'pricing_manager'
  | 'compliance_officer';

export type LogisticsPortalPermission =
  | 'logistics:overview'
  | 'logistics:shipments'
  | 'logistics:stations'
  | 'logistics:routes'
  | 'logistics:pricing'
  | 'logistics:documents'
  | 'logistics:verification'
  | 'logistics:profile'
  | 'logistics:team';

export interface PortalMembership {
  id: string;
  portalType: PortalType;
  entityId: string;
  entityName: string;
  ownerId: string;
  memberEmail: string;
  memberName: string;
  memberUid?: string;
  roleId: string;
  roleLabel: string;
  permissions: string[];
  assignedStationIds?: string[];
  status: 'active' | 'revoked';
  assignedBy: string;
  assignedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PortalAccessRecord {
  id: string;
  membershipId: string;
  portalType: PortalType;
  entityId: string;
  memberUid: string;
  roleId: string;
  permissions: string[];
  assignedStationIds?: string[];
  status: 'active' | 'revoked';
  updatedAt?: unknown;
}

export type PaymentMethod = 'mpesa_stk' | 'mpesa_paybill' | 'card' | 'cod';
export type PaymentStatus =
  | 'pending'
  | 'processing'
  | 'awaiting_verification'
  | 'paid'
  | 'failed'
  | 'cancelled'
  | 'refunded'
  | 'partially_refunded';

export type SuborderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Processing'
  | 'Ready for Pickup'
  | 'Assigned to Courier'
  | 'Picked Up'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Arrived at Pickup Station'
  | 'Delivered'
  | 'Picked by Buyer'
  | 'Failed Delivery'
  | 'Returned'
  | 'Cancelled';

export type DeliveryStatus =
  | 'Pending'
  | 'Awaiting Seller Preparation'
  | 'Ready for Pickup'
  | 'Awaiting Courier'
  | 'Assigned'
  | 'Picked Up'
  | 'In Transit'
  | 'Out for Delivery'
  | 'Arrived at Pickup Station'
  | 'Delivered'
  | 'Picked by Buyer'
  | 'Failed'
  | 'Returned'
  | 'Cancelled';

export type VehicleKind = 'boda' | 'motorbike' | 'van' | 'pickup' | 'bicycle' | 'truck';

export type FulfilmentMethod = 'seller_managed' | 'adbay_courier' | 'third_party' | 'logistics_partner' | 'pickup_station';

export type HandlingTag = 'bulky' | 'fragile' | 'heavy' | 'oversized' | 'perishable' | 'liquid';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phone?: string;
  photoUrl?: string;
  role: UserRole;
  roles?: string[];
  status?: 'active' | 'suspended';
  emailVerified?: boolean;
  preferredPayment?: PaymentMethod;
  customPermissions?: string[];
  revokedPermissions?: string[];
  lastLoginAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminRecord {
  uid: string;
  email?: string;
  isSuperAdmin?: boolean;
  role?: string;
  roles?: string[];
  permissions?: string[];
  status?: 'active' | 'suspended';
  grantedBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleDefinition {
  id: string;
  name: string;
  slug: string;
  description: string;
  isSystem: boolean;
  isAdminTier: boolean;
  permissions: string[];
  createdBy?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Address {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  county: string;
  town: string;
  street: string;
  isDefault: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type SellerAccountType = 'seller' | 'company' | 'brand';
export type DocumentReviewStatus = 'none' | 'awaiting_review' | 'approved' | 'rejected';
export type VerificationStatus = 'unsubmitted' | 'awaiting_verification' | 'verified' | 'rejected';

export interface Seller {
  id: string;
  ownerId: string;
  accountType?: SellerAccountType;
  fullName: string;
  storeName: string;
  slug: string;
  email: string;
  phone: string;
  description: string;
  location: string;
  idDocumentRef: string;
  documentUrl?: string;
  photoUrl?: string;
  documentUrls?: string[];
  photoUrls?: string[];
  documentReviewStatus?: DocumentReviewStatus;
  documentReviewNote?: string;
  verificationStatus?: VerificationStatus;
  verificationDocUrls?: string[];
  verificationPhotoUrls?: string[];
  verificationNote?: string;
  payoutMethod: 'mpesa' | 'bank';
  payoutAccountMasked: string;
  agreedPolicy: boolean;
  status:
    | 'pending'
    | 'pending_first_approval'
    | 'under_review'
    | 'approved'
    | 'approved_with_pending_changes'
    | 'rejected'
    | 'rejected_first_application'
    | 'suspended';
  everApproved?: boolean;
  whatsapp?: string;
  openingHours?: string;
  live_data?: Record<string, unknown>;
  pending_data?: Record<string, unknown> | null;
  hasPendingChanges?: boolean;
  pendingSubmittedAt?: unknown;
  pendingRejectionReason?: string;
  verified: boolean;
  isOfficial?: boolean;
  commissionRate?: number;
  ratingAvg?: number;
  totalSalesKES?: number;
  isDemo?: boolean;
  staffUids?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Store {
  id: string;
  ownerId: string;
  accountType?: SellerAccountType;
  storeName: string;
  slug: string;
  description: string;
  location: string;
  logoUrl?: string;
  bannerUrl?: string;
  whatsapp?: string;
  openingHours?: string;
  live_data?: Record<string, unknown>;
  pending_data?: Record<string, unknown> | null;
  hasPendingChanges?: boolean;
  pendingSubmittedAt?: unknown;
  pendingRejectionReason?: string;
  everApproved?: boolean;
  status:
    | 'pending'
    | 'pending_first_approval'
    | 'under_review'
    | 'approved'
    | 'approved_with_pending_changes'
    | 'rejected'
    | 'rejected_first_application'
    | 'suspended';
  verified: boolean;
  isOfficial?: boolean;
  commissionRate?: number;
  ratingAvg?: number;
  totalSalesKES?: number;
  isDemo?: boolean;
  staffUids?: string[];
  updatedAt?: unknown;
}

export interface Courier {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string;
  nationalIdRef: string;
  vehicleType: VehicleKind;
  plateNumber?: string;
  operatingLocation: string;
  photoUrl?: string;
  documentUrl?: string;
  documentUrls?: string[];
  photoUrls?: string[];
  documentReviewStatus?: DocumentReviewStatus;
  documentReviewNote?: string;
  verificationStatus?: VerificationStatus;
  verificationDocUrls?: string[];
  verificationPhotoUrls?: string[];
  verificationNote?: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  isOfficial?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CourierDirectoryEntry {
  id: string;
  userId: string;
  fullName: string;
  vehicleType: VehicleKind;
  plateNumber?: string;
  operatingLocation: string;
  status: 'pending' | 'approved' | 'rejected' | 'suspended';
  isOfficial?: boolean;
  updatedAt?: unknown;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  iconName?: string;
  parentId?: string | null;
  level?: number;
  description?: string;
  imageUrl?: string;
  subcategories: string[];
  commissionRate: number;
  sortOrder: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface Brand {
  id: string;
  name: string;
  slug: string;
  companyName?: string;
  country?: string;
  categoryFocus?: string;
  description?: string;
  logoUrl?: string;
  ownerId?: string;
  isOfficial?: boolean;
  documentUrls?: string[];
  photoUrls?: string[];
  documentReviewStatus?: DocumentReviewStatus;
  documentReviewNote?: string;
  featured: boolean;
  active: boolean;
  updatedAt?: unknown;
}

export interface ProductVariation {
  name: string;
  options: string[];
}

export type ProductWeightUnit = 'kg' | 'g' | 'lb' | 'oz' | 'L' | 'ml' | 'pcs';

export interface LogisticsCategoryRate {
  shippingFeeKES: number;
  pickupStationFeeKES: number;
}

export interface LogisticsRouteZone {
  id: string;
  zoneName: string;
  county: string;
  towns: string[];
  standardFeeKES: number;
  expressFeeKES?: number;
  pickupStationFeeKES: number;
  estimatedEta?: string;
  active: boolean;
}

export interface LogisticsCompany {
  id: string;
  ownerId: string;
  companyName: string;
  slug: string;
  contactName: string;
  email: string;
  phone: string;
  registrationRef: string;
  description: string;
  logoUrl?: string;
  coverageCounties: string[];
  defaultShippingFeeKES: number;
  defaultExpressFeeKES?: number;
  defaultPickupStationFeeKES: number;
  shippingInfo?: string;
  categoryRates: Record<string, LogisticsCategoryRate>;
  routeZones?: LogisticsRouteZone[];
  documentUrls?: string[];
  photoUrls?: string[];
  documentReviewStatus?: DocumentReviewStatus;
  documentReviewNote?: string;
  verificationStatus?: VerificationStatus;
  verificationDocUrls?: string[];
  verificationPhotoUrls?: string[];
  verificationNote?: string;
  status: 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended';
  verified: boolean;
  isOfficial?: boolean;
  staffUids?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LogisticsRatePublic {
  id: string;
  ownerId: string;
  companyName: string;
  logoUrl?: string;
  coverageCounties: string[];
  defaultShippingFeeKES: number;
  defaultExpressFeeKES?: number;
  defaultPickupStationFeeKES: number;
  shippingInfo?: string;
  categoryRates: Record<string, LogisticsCategoryRate>;
  routeZones?: LogisticsRouteZone[];
  status: 'pending' | 'under_review' | 'approved' | 'rejected' | 'suspended';
  verified: boolean;
  isOfficial?: boolean;
  staffUids?: string[];
  updatedAt?: unknown;
}

export interface PickupPoint {
  id: string;
  name: string;
  county: string;
  town: string;
  areaNote?: string;
  operatingHours?: string;
  feeKES: number;
  logisticsCompanyId?: string;
  logisticsCompanyName?: string;
  managedBy: 'admin' | 'logistics';
  staffUids?: string[];
  assignedAgentUids?: string[];
  assignedAgents?: Array<{ uid: string; name: string }>;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BuyerProductPickupItemCode {
  codeHash: string;
  codeMasked: string;
  generatedAt?: string;
  pickedByBuyer?: boolean;
  pickedAt?: string;
  verifiedBy?: string;
  verifierRole?: string;
}

export interface BuyerPickupProof {
  nationalIdLast4: string;
  nationalIdHash: string;
  itemCodes: Record<string, BuyerProductPickupItemCode>;
}

export interface BuyerPickupPlainCodesDoc {
  suborderId: string;
  orderNumber: string;
  nationalIdLast4: string;
  codes: Record<string, { code: string; productName: string; generatedAt: string }>;
  updatedAt?: unknown;
}

export interface Product {
  id: string;
  sellerId: string;
  storeId?: string;
  sellerName: string;
  sellerVerified: boolean;
  name: string;
  slug: string;
  sku: string;
  categoryId: string;
  subcategory?: string;
  brand?: string;
  description: string;
  specs?: Record<string, string>;
  categoryAttributes?: Record<string, string>;
  priceKES: number;
  originalPriceKES?: number;
  discountPercent?: number;
  stock: number;
  images: string[];
  variations?: ProductVariation[];
  weightKg?: number;
  weightValue?: number;
  weightUnit?: ProductWeightUnit;
  dimensionsCm?: string;
  shippingInfo?: string;
  handlingTags?: HandlingTag[];
  expressDeliveryEnabled?: boolean;
  expressDeliveryFeeKES?: number;
  condition: 'new' | 'refurbished';
  freeDelivery: boolean;
  deliveryFeeKES?: number;
  deliveryLocations?: string[];
  ratingAvg?: number;
  reviewCount?: number;
  salesCount?: number;
  isFlashDeal?: boolean;
  isFeatured?: boolean;
  isDemo?: boolean;
  staffUids?: string[];
  everApproved?: boolean;
  live_data?: Record<string, unknown>;
  pending_data?: Record<string, unknown> | null;
  hasPendingChanges?: boolean;
  pendingSubmittedAt?: unknown;
  pendingRejectionReason?: string;
  status: 'active' | 'draft' | 'pending' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface InventoryRecord {
  id: string;
  productId: string;
  productName?: string;
  sellerId: string;
  storeId?: string;
  staffUids?: string[];
  changeQty: number;
  previousStock: number;
  newStock: number;
  reason: 'sale' | 'restock' | 'cancel_restore' | 'return_restore' | 'adjustment';
  referenceId?: string;
  actorId: string;
  createdAt?: unknown;
}

export interface CartItem {
  id: string;
  userId: string;
  productId: string;
  sellerId: string;
  quantity: number;
  selectedVariation?: string;
  updatedAt?: unknown;
}

export interface OrderItemSnapshot {
  productId: string;
  name: string;
  slug: string;
  sku: string;
  image: string;
  priceKES: number;
  quantity: number;
  selectedVariation?: string;
  handlingTags?: HandlingTag[];
  itemStatus?: SuborderStatus;
}

export interface Order {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail?: string;
  customerPhone: string;
  deliveryAddressText: string;
  deliveryCounty: string;
  deliveryTown?: string;
  matchedRouteZoneName?: string;
  deliveryMethod: 'standard' | 'express' | 'pickup';
  pickupPointId?: string;
  pickupPointName?: string;
  logisticsCompanyId?: string;
  logisticsCompanyName?: string;
  couponCode?: string;
  subtotalKES: number;
  discountKES: number;
  deliveryFeeKES: number;
  totalKES: number;
  paymentId?: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentRef?: string;
  quoteId?: string;
  status: 'pending' | 'confirmed' | 'processing' | 'in_transit' | 'delivered' | 'cancelled';
  isDemoTransaction?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Suborder {
  id: string;
  orderId: string;
  orderNumber: string;
  sellerId: string;
  storeId?: string;
  sellerName: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  deliveryAddressText: string;
  deliveryCounty: string;
  deliveryTown?: string;
  matchedRouteZoneName?: string;
  deliveryMethod?: 'standard' | 'express' | 'pickup';
  pickupPointId?: string;
  pickupPointName?: string;
  logisticsCompanyId?: string;
  logisticsCompanyName?: string;
  items: OrderItemSnapshot[];
  subtotalKES: number;
  discountKES?: number;
  commissionRate: number;
  commissionKES: number;
  sellerEarningKES: number;
  deliveryFeeKES: number;
  deliveryId?: string;
  fulfilmentMethod?: FulfilmentMethod;
  courierId?: string;
  courierName?: string;
  driverUid?: string;
  driverName?: string;
  driverContact?: string;
  vehicleType?: VehicleKind;
  vehiclePlate?: string;
  driverConfirmedReceipt?: boolean;
  driverConfirmedReceiptAt?: unknown;
  stationArrivalConfirmed?: boolean;
  stationArrivalConfirmedAt?: unknown;
  stationArrivalConfirmedByUid?: string;
  stationArrivalConfirmedByName?: string;
  stationManagerConfirmedPickup?: boolean;
  stationManagerConfirmedPickupAt?: unknown;
  stationManagerConfirmedByName?: string;
  buyerConfirmedPickup?: boolean;
  buyerConfirmedPickupAt?: unknown;
  trackingCode?: string;
  buyerPickupProof?: BuyerPickupProof;
  refundStatus?: 'none' | 'partial' | 'full';
  refundedAmountKES?: number;
  staffUids?: string[];
  status: SuborderStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryRecord {
  id: string;
  parentOrderId: string;
  suborderId: string;
  orderNumber: string;
  sellerId: string;
  customerId: string;
  courierId?: string;
  courierName?: string;
  driverUid?: string;
  driverName?: string;
  driverContact?: string;
  vehicleType?: VehicleKind;
  vehiclePlate?: string;
  driverConfirmedReceipt?: boolean;
  driverConfirmedReceiptAt?: unknown;
  stationArrivalConfirmed?: boolean;
  stationArrivalConfirmedAt?: unknown;
  stationArrivalConfirmedByUid?: string;
  stationArrivalConfirmedByName?: string;
  stationManagerConfirmedPickup?: boolean;
  stationManagerConfirmedPickupAt?: unknown;
  stationManagerConfirmedByName?: string;
  buyerConfirmedPickup?: boolean;
  buyerConfirmedPickupAt?: unknown;
  logisticsCompanyId?: string;
  logisticsCompanyName?: string;
  pickupPointId?: string;
  pickupPointName?: string;
  pickupAddress: string;
  destinationAddress: string;
  customerCounty: string;
  deliveryTown?: string;
  matchedRouteZoneName?: string;
  customerContact: string;
  deliveryFeeKES: number;
  deliveryMethod: FulfilmentMethod;
  thirdPartyProvider?: string;
  trackingReference: string;
  staffUids?: string[];
  status: DeliveryStatus;
  proofOfDeliveryUrl?: string;
  failureReason?: string;
  pickupTime?: unknown;
  dispatchTime?: unknown;
  deliveryTime?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeliveryJob {
  id: string;
  suborderId: string;
  orderNumber: string;
  sellerId: string;
  sellerName: string;
  pickupLocation: string;
  deliveryCounty: string;
  deliveryFeeKES: number;
  courierId?: string;
  courierName?: string;
  status: 'open' | 'claimed' | 'completed' | 'cancelled';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentRecord {
  id: string;
  orderId: string;
  userId: string;
  method: PaymentMethod;
  amountKES: number;
  reference?: string;
  checkoutRequestId?: string;
  mpesaReceiptNumber?: string;
  phoneMasked?: string;
  gatewayVerified?: boolean;
  verifiedAmountKES?: number;
  verificationNote?: string;
  verifiedBy?: string;
  verifiedAt?: unknown;
  status:
    | 'pending'
    | 'processing'
    | 'awaiting_verification'
    | 'paid'
    | 'confirmed'
    | 'failed'
    | 'cancelled'
    | 'refunded'
    | 'partially_refunded';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TransactionRecord {
  id: string;
  orderId: string;
  suborderId?: string;
  paymentId?: string;
  sellerId?: string;
  userId: string;
  type: 'payment' | 'commission' | 'seller_earning' | 'refund' | 'payout';
  grossAmountKES: number;
  discountKES?: number;
  deliveryFeeKES?: number;
  commissionKES?: number;
  refundKES?: number;
  netAmountKES: number;
  currency: 'KES';
  status: 'pending' | 'held' | 'settled' | 'refunded' | 'failed';
  reference?: string;
  createdAt?: unknown;
}

export interface CommissionRecord {
  id: string;
  orderId: string;
  suborderId: string;
  sellerId: string;
  categoryId?: string;
  ratePercent: number;
  grossSalesKES: number;
  netSalesKES: number;
  commissionAmountKES: number;
  deliveryCommissionKES?: number;
  sellerEarningKES: number;
  refundedAmountKES?: number;
  settlementDay?: string;
  staffUids?: string[];
  status: 'held' | 'eligible' | 'paid' | 'refunded';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Payout {
  id: string;
  sellerId: string;
  sellerName: string;
  amountKES: number;
  method: 'mpesa' | 'bank';
  destinationMasked: string;
  status: 'pending' | 'approved' | 'processing' | 'paid' | 'failed' | 'rejected';
  reference?: string;
  failureReason?: string;
  processedBy?: string;
  staffUids?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Refund {
  id: string;
  orderId: string;
  suborderId: string;
  userId: string;
  sellerId: string;
  amountKES: number;
  reason: string;
  restockItems?: boolean;
  status: 'requested' | 'approved' | 'processed' | 'rejected';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Review {
  id: string;
  productId: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  reported: boolean;
  status: 'published' | 'hidden';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SellerReview {
  id: string;
  sellerId: string;
  sellerName?: string;
  storeId?: string;
  productId?: string;
  suborderId: string;
  orderNumber?: string;
  userId: string;
  userName: string;
  rating: number;
  comment: string;
  verifiedPurchase: boolean;
  reported: boolean;
  sellerReply?: string;
  sellerReplyAt?: unknown;
  status: 'published' | 'hidden';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Conversation {
  id: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  productId?: string;
  productName?: string;
  lastMessage?: string;
  blocked: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ChatMessage {
  id: string;
  conversationId?: string;
  senderId: string;
  recipientId?: string;
  senderName: string;
  body: string;
  createdAt?: unknown;
}

export interface Coupon {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed';
  discountValue: number;
  minSpendKES: number;
  sellerId?: string;
  staffUids?: string[];
  active: boolean;
  expiresAt?: unknown;
  createdAt?: unknown;
}

export interface Promotion {
  id: string;
  title: string;
  subtitle?: string;
  ctaText: string;
  ctaLink: string;
  imageUrl: string;
  sortOrder: number;
  active: boolean;
}

export interface MarketplaceSettings {
  defaultCommissionRate: number;
  defaultCommissionDecimal?: number;
  deliveryCommissionRate?: number;
  standardDeliveryFeeKES: number;
  expressDeliveryFeeKES: number;
  pickupBaseFeeKES?: number;
  freeDeliveryThresholdKES: number;
  categoryShippingRates?: Record<string, number>;
  settlementSchedule?: 'weekly' | 'biweekly' | 'monthly';
  settlementDay?: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';
  settlementHoldDays?: number;
  /** Disabled by default (only Home Delivery + Pickup Station active). */
  logisticsCompaniesEnabled?: boolean;
  homeDeliveryEnabled?: boolean;
  pickupStationsEnabled?: boolean;
  supportEmail: string;
  updatedAt?: unknown;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorEmail?: string;
  action: string;
  targetCollection: string;
  targetId: string;
  details?: string;
  previousValue?: string;
  newValue?: string;
  deviceInfo?: string;
  createdAt?: unknown;
}

export interface CmsPageVersionEntry {
  version: string;
  updatedAt: string;
  updatedBy: string;
  changeSummary?: string;
}

export interface CmsPage {
  id: string;
  slug: string;
  title: string;
  content: string;
  metaTitle?: string;
  metaDescription?: string;
  version?: string;
  lastUpdatedDate?: string;
  changeSummary?: string; // Internal admin-only note; never shown publicly
  versionHistory?: CmsPageVersionEntry[];
  published: boolean;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface SiteContentConfig {
  id: string;
  announcementEnabled: boolean;
  announcementText: string;
  announcementLink?: string;
  homepageHeadline: string;
  homepageSubheadline: string;
  contactEmail: string;
  contactPhone: string;
  whatsappNumber?: string;
  socialFacebook?: string;
  socialInstagram?: string;
  socialTwitter?: string;
  socialTiktok?: string;
  socialYoutube?: string;
  seoDefaultTitle: string;
  seoDefaultDescription: string;
  seoKeywords?: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface FaqItem {
  id: string;
  question: string;
  answer: string;
  category: string;
  sortOrder: number;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SupportTicket {
  id: string;
  userId: string;
  userName: string;
  subject: string;
  message: string;
  status: 'open' | 'in_progress' | 'resolved';
  adminReply?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: 'order' | 'payment' | 'delivery' | 'seller' | 'message' | 'promo' | 'system';
  channel?: 'in_app' | 'sms' | 'email' | 'push';
  link?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AdminNotification {
  id: string;
  actorId: string;
  actorName: string;
  entityType: 'seller' | 'courier' | 'logistics' | 'brand' | 'verification' | 'document_update' | 'order' | 'support' | 'system';
  entityId: string;
  title: string;
  body: string;
  link?: string;
  read: boolean;
  createdAt?: unknown;
}
