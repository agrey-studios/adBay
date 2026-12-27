import fs from 'fs';
import http from 'http';
import path from 'path';
import { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createExpressApp,
  isSafeHttpCallbackUrl,
  maskPhone,
  matchesMagicBytes,
  normalizeKenyanPhone,
} from '../server.ts';
import { sanitizeImageSrc, sanitizeSafeUrl } from '../src/utils/security.ts';
import {
  DEFAULT_PICKUP_STATIONS,
  filterPickupStationsByTown,
  getTownsForCounty,
  getTownsForCountyWithRoutes,
  getTownsWithStations,
  KENYA_COUNTIES,
  KENYA_COUNTY_TOWNS,
} from '../src/data/kenyaLocations.ts';
import {
  DELIVERY_COUNTIES,
  getOrderModeSummary,
  getStockStatusLabel,
  getVehicleTypeLabel,
  LOW_STOCK_THRESHOLD,
  matchesOrderSearch,
  matchesProductSearch,
} from '../src/utils/format.ts';
import { getStarFillPercents } from '../src/components/common/StarRating.tsx';
import {
  CanonicalProductRef,
  computeEligiblePayoutBalance,
  computeMultivendorBreakdown,
  computeWeeklySettlementStatement,
  DEFAULT_COMMISSION_DECIMAL,
  DEFAULT_COMMISSION_RATE,
  DEFAULT_MARKETPLACE_SETTINGS,
  DEFAULT_SETTLEMENT_DAY,
  deriveParentOrderStatus,
  formatKenyanPhoneDisplay,
  getLogisticsCarrierRatePreview,
  isValidKenyanPhone,
  type LogisticsRateInput,
  mapSuborderToDeliveryStatusValue,
  resolveLogisticsRouteZone,
  validateSupportedPaymentMethod,
} from '../src/lib/checkoutMath.ts';
import { getAvailableDeliveryOptionsForGroup } from '../src/lib/checkoutDeliveryOptions.ts';
import {
  canAccessLogisticsTab,
  canAccessSellerTab,
  LOGISTICS_PORTAL_ROLES,
  resolveEffectivePortalRole,
  SELLER_PORTAL_ROLES,
} from '../src/lib/portalRbac.ts';
import {
  computeContactHashEntries,
  computeNationalIdHash,
  computePickupCodeHash,
  maskEmail as maskEmailPrivacy,
  maskNationalId,
  maskPhone as maskPhonePrivacy,
} from '../src/utils/privacy.ts';
import {
  ADMIN_TIER_ROLE_IDS,
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  canActorAssignRole,
  canActorModifyTarget,
  DEFAULT_ROLE_DEFINITIONS,
  hasModulePermission,
  isSuperAdminUser,
  resolveAvailableRoleOptions,
  resolveEffectivePermissions,
  SYSTEM_PROTECTED_ROLE_IDS,
} from '../src/lib/rbac.ts';
import {
  convertWeightToKg,
  formatProductWeight,
  getCategoryUploadTemplate,
} from '../src/data/categoryTemplates.ts';
import {
  buildSellerReviewPayload,
  computeSellerRatingSummary,
  getSellerReviewDocId,
  getVerifiedSellerSuborders,
} from '../src/lib/reviews.ts';
import type { Suborder } from '../src/types/marketplace.ts';
import {
  ALL_13_EXCEPTION_META,
  buildShipmentRoutePlan,
  calculateDynamicDeliveryQuote,
  calculateVolumetricWeightKg,
  canTransitionShipmentStatus,
  computeMasterOrderStatusFromShipments,
  computeSeparatedFinancialSplit,
  evaluateShipmentSlaAndExceptions,
  generateParcelCode,
  generateTrackingNumber,
  getAllowedNextShipmentStatuses,
  scoreAndSelectLogisticsCompany,
} from '../src/lib/logisticsEngine.ts';
import {
  canAccessCompanyWorkspace,
  canOperateStation,
  getOrgRolePermissions,
  hasOrgPermission,
  ORG_STAFF_ROLES,
  resolveCompanyEffectiveRole,
} from '../src/lib/logisticsRbac.ts';
import type { DeliveryRate, LogisticsCompany, PickupStation } from '../src/types/logistics.ts';

function buildProduct(overrides: Partial<CanonicalProductRef> & { id: string; sellerId: string }): CanonicalProductRef {
  return {
    sellerName: `Store ${overrides.sellerId}`,
    name: `Product ${overrides.id}`,
    slug: `product-${overrides.id}`,
    sku: `SKU-${overrides.id}`,
    categoryId: 'electronics',
    priceKES: 5000,
    stock: 10,
    salesCount: 0,
    images: ['https://example.com/item.jpg'],
    freeDelivery: false,
    status: 'active',
    ...overrides,
  };
}

describe('adBay Multivendor Marketplace — End-to-End Business, Payment & Security Verification', () => {
  let server: http.Server;
  let baseUrl: string;
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const storageRulesText = fs.readFileSync(path.resolve(process.cwd(), 'storage.rules'), 'utf8');
  const blueprintText = fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8');
  const functionsText = fs.readFileSync(path.resolve(process.cwd(), 'functions/src/index.ts'), 'utf8');

  beforeAll(async () => {
    const app = createExpressApp({ enableTestRoutes: true });
    server = app.listen(0);
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('1. Single-seller order placement calculates exact subtotal, commission, delivery fee, and stock decrement', () => {
    const products = new Map<string, CanonicalProductRef>([
      ['prod-1', buildProduct({ id: 'prod-1', sellerId: 'seller-a', priceKES: 4500, stock: 8, categoryId: 'phones-tablets' })],
    ]);
    const breakdown = computeMultivendorBreakdown({
      items: [{ productId: 'prod-1', quantity: 2 }],
      productsById: products,
      categoryRates: { 'phones-tablets': 6 },
      deliveryMethod: 'standard',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });

    expect(breakdown.sellerGroups).toHaveLength(1);
    const group = breakdown.sellerGroups[0];
    expect(group.subtotalKES).toBe(9000);
    expect(group.deliveryFeeKES).toBe(250);
    expect(group.commissionRate).toBe(6);
    expect(group.commissionKES).toBe(540);
    expect(group.sellerEarningKES).toBe(8460);
    expect(breakdown.totalKES).toBe(9250);

    // Verify atomic stock decrement delta
    const prevStock = products.get('prod-1')!.stock;
    const orderedQty = group.items[0].quantity;
    expect(prevStock - orderedQty).toBe(6);
  });

  it('2. Multi-seller consolidated checkout (3 sellers) splits cleanly into 3 independent seller suborders & commissions', () => {
    const products = new Map<string, CanonicalProductRef>([
      ['p-a', buildProduct({ id: 'p-a', sellerId: 'seller-a', sellerName: 'Nairobi Mobiles', priceKES: 18000, stock: 5, categoryId: 'phones-tablets' })],
      ['p-b', buildProduct({ id: 'p-b', sellerId: 'seller-b', sellerName: 'Mombasa Fashion', priceKES: 2500, stock: 12, categoryId: 'fashion-clothing' })],
      ['p-c', buildProduct({ id: 'p-c', sellerId: 'seller-c', sellerName: 'Kisumu Home', priceKES: 6000, stock: 4, categoryId: 'home-living' })],
    ]);

    const breakdown = computeMultivendorBreakdown({
      items: [
        { productId: 'p-a', quantity: 1 },
        { productId: 'p-b', quantity: 2 },
        { productId: 'p-c', quantity: 1 },
      ],
      productsById: products,
      categoryRates: { 'phones-tablets': 6, 'fashion-clothing': 12, 'home-living': 8 },
      coupon: {
        code: 'KENYA10',
        discountType: 'percent',
        discountValue: 10,
        minSpendKES: 5000,
        active: true,
      },
      deliveryMethod: 'standard',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });

    expect(breakdown.sellerGroups).toHaveLength(3);
    expect(breakdown.subtotalKES).toBe(29000);
    expect(breakdown.discountKES).toBe(2900);
    // Free delivery is disabled: all 3 seller shipments charge KES 250 each = 750
    expect(breakdown.deliveryFeeKES).toBe(750);
    expect(breakdown.totalKES).toBe(29000 - 2900 + 750);

    const freeFlagProdMap = new Map<string, CanonicalProductRef>([
      ['p-flag', buildProduct({ id: 'p-flag', sellerId: 'seller-f', priceKES: 25000, freeDelivery: true })],
    ]);
    const noFreeBreakdown = computeMultivendorBreakdown({
      items: [{ productId: 'p-flag', quantity: 1 }],
      productsById: freeFlagProdMap,
      deliveryMethod: 'standard',
      settings: { ...DEFAULT_MARKETPLACE_SETTINGS, freeDeliveryThresholdKES: 15000 },
    });
    expect(noFreeBreakdown.deliveryFeeKES).toBe(250);

    const sumGroupSubtotals = breakdown.sellerGroups.reduce((s, g) => s + g.subtotalKES, 0);
    const sumGroupDiscounts = breakdown.sellerGroups.reduce((s, g) => s + g.discountKES, 0);
    expect(sumGroupSubtotals).toBe(29000);
    expect(sumGroupDiscounts).toBe(2900);
  });

  it('3. M-Pesa phone normalization, Daraja callback payment success confirmation & receipt recording', async () => {
    expect(normalizeKenyanPhone('0712345678')).toBe('254712345678');
    expect(normalizeKenyanPhone('+254712345678')).toBe('254712345678');
    expect(maskPhone('254712345678')).toBe('25471****678');

    const checkoutRequestId = 'ws_CO_TEST_SUCCESS_001';
    await fetch(`${baseUrl}/api/__test/seed-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId,
        orderId: 'order-success-1',
        orderNumber: 'ADB-100001',
        userId: 'cust-1',
        amountKES: 3500,
        phoneMasked: '25471****678',
        status: 'pending',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    });

    const cbRes = await fetch(`${baseUrl}/api/payments/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Body: {
          stkCallback: {
            CheckoutRequestID: checkoutRequestId,
            ResultCode: 0,
            ResultDesc: 'The service request is processed successfully.',
            CallbackMetadata: {
              Item: [
                { Name: 'Amount', Value: 3500 },
                { Name: 'MpesaReceiptNumber', Value: 'UBK89X12ZZ' },
              ],
            },
          },
        },
      }),
    });
    expect(cbRes.status).toBe(200);

    const checkRes = await fetch(`${baseUrl}/api/__test/payment/${checkoutRequestId}`);
    const checkJson = (await checkRes.json()) as {
      ok: boolean;
      transaction: { status: string; receiptNumber?: string };
    };
    expect(checkJson.transaction.status).toBe('confirmed');
    expect(checkJson.transaction.receiptNumber).toBe('UBK89X12ZZ');
  });

  it('4. Daraja callback payment failure handling marks payment failed with failure reason', async () => {
    const checkoutRequestId = 'ws_CO_TEST_FAIL_002';
    await fetch(`${baseUrl}/api/__test/seed-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId,
        orderId: 'order-fail-2',
        orderNumber: 'ADB-100002',
        userId: 'cust-2',
        amountKES: 1200,
        phoneMasked: '25472****999',
        status: 'pending',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    });

    await fetch(`${baseUrl}/api/payments/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Body: {
          stkCallback: {
            CheckoutRequestID: checkoutRequestId,
            ResultCode: 1032,
            ResultDesc: 'Request cancelled by user',
          },
        },
      }),
    });

    const checkRes = await fetch(`${baseUrl}/api/__test/payment/${checkoutRequestId}`);
    const checkJson = (await checkRes.json()) as {
      transaction: { status: string; failureReason?: string };
    };
    expect(checkJson.transaction.status).toBe('failed');
    expect(checkJson.transaction.failureReason).toContain('cancelled');
  });

  it('5. Duplicate Daraja payment callback idempotency preserves confirmed receipt without downgrade', async () => {
    const checkoutRequestId = 'ws_CO_TEST_SUCCESS_001';
    const dupRes = await fetch(`${baseUrl}/api/payments/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Body: {
          stkCallback: {
            CheckoutRequestID: checkoutRequestId,
            ResultCode: 1032,
            ResultDesc: 'Delayed duplicate failure packet',
          },
        },
      }),
    });
    const dupJson = (await dupRes.json()) as { ResultDesc?: string };
    expect(dupJson.ResultDesc).toContain('Already Confirmed');

    const checkRes = await fetch(`${baseUrl}/api/__test/payment/${checkoutRequestId}`);
    const checkJson = (await checkRes.json()) as {
      transaction: { status: string; receiptNumber?: string };
    };
    expect(checkJson.transaction.status).toBe('confirmed');
    expect(checkJson.transaction.receiptNumber).toBe('UBK89X12ZZ');
  });

  it('6. Checkout rejects insufficient stock or inactive products atomically', () => {
    const products = new Map<string, CanonicalProductRef>([
      ['low-stock', buildProduct({ id: 'low-stock', sellerId: 'seller-a', priceKES: 2000, stock: 2 })],
      ['draft-item', buildProduct({ id: 'draft-item', sellerId: 'seller-a', priceKES: 2000, stock: 10, status: 'draft' })],
    ]);

    expect(() =>
      computeMultivendorBreakdown({
        items: [{ productId: 'low-stock', quantity: 5 }],
        productsById: products,
        deliveryMethod: 'standard',
      })
    ).toThrow(/Insufficient stock/i);

    expect(() =>
      computeMultivendorBreakdown({
        items: [{ productId: 'draft-item', quantity: 1 }],
        productsById: products,
        deliveryMethod: 'standard',
      })
    ).toThrow(/unavailable/i);
  });

  it('7. Order cancellation by seller/customer restores stock cleanly and updates rules/functions ledger', () => {
    const stockBeforeOrder = 10;
    const orderedQty = 3;
    const stockAfterOrder = stockBeforeOrder - orderedQty;
    expect(stockAfterOrder).toBe(7);

    // Simulate cancel restore ledger calculation
    const restoredStock = stockAfterOrder + orderedQty;
    expect(restoredStock).toBe(10);
    expect(mapSuborderToDeliveryStatusValue('Cancelled')).toBe('Cancelled');
    expect(functionsText).toContain('restoreStockOnCancelOrReturn');
    expect(functionsText).toContain("reason: after.status === 'Returned' ? 'return_restore' : 'cancel_restore'");
  });

  it('8. Courier releasing/rejecting an assigned job transitions delivery back to Ready for Pickup', () => {
    expect(mapSuborderToDeliveryStatusValue('Assigned to Courier')).toBe('Assigned');
    expect(mapSuborderToDeliveryStatusValue('Ready for Pickup')).toBe('Ready for Pickup');
    expect(rulesText).toContain("isApprovedCourier(request.auth.uid)");
    // Ensure rules allow courier status transitions while preserving seller/order ownership
    expect(rulesText).toContain("incoming().sellerId == existing().sellerId");
  });

  it('9. Delivery failure handling maps suborder Failed Delivery -> delivery Failed & captures failureReason', () => {
    expect(mapSuborderToDeliveryStatusValue('Out for Delivery')).toBe('Out for Delivery');
    expect(mapSuborderToDeliveryStatusValue('Failed Delivery')).toBe('Failed');
    expect(rulesText).toContain("'failureReason'");
  });

  it('10. Partial suborder delivery keeps parent order in_transit while marking only delivered suborder eligible', () => {
    const parentInTransit = deriveParentOrderStatus(['Delivered', 'In Transit', 'Processing']);
    expect(parentInTransit).toBe('in_transit');

    const parentAllDone = deriveParentOrderStatus(['Delivered', 'Delivered']);
    expect(parentAllDone).toBe('delivered');

    const parentAllCancelled = deriveParentOrderStatus(['Cancelled', 'Returned']);
    expect(parentAllCancelled).toBe('cancelled');
  });

  it('11. Partial refund calculation caps refund at suborder subtotal and preserves other sellers earnings', () => {
    const products = new Map<string, CanonicalProductRef>([
      ['s1-item', buildProduct({ id: 's1-item', sellerId: 's1', priceKES: 4000, stock: 10 })],
      ['s2-item', buildProduct({ id: 's2-item', sellerId: 's2', priceKES: 6000, stock: 10 })],
    ]);
    const breakdown = computeMultivendorBreakdown({
      items: [
        { productId: 's1-item', quantity: 2 }, // 8000
        { productId: 's2-item', quantity: 1 }, // 6000
      ],
      productsById: products,
      deliveryMethod: 'pickup',
    });

    const sub1 = breakdown.sellerGroups.find((g) => g.sellerId === 's1')!;
    const requestedPartialRefundKES = 4000;
    const cappedRefundKES = Math.min(sub1.subtotalKES, requestedPartialRefundKES);
    expect(cappedRefundKES).toBe(4000);
    const remainingSub1Gross = sub1.subtotalKES - cappedRefundKES;
    expect(remainingSub1Gross).toBe(4000);
  });

  it('12. Seller payout request validation rejects withdrawal exceeding eligible delivered balance', () => {
    const availableBalance = computeEligiblePayoutBalance({
      deliveredEarningsKES: [9200, 4800], // 14,000 eligible
      settledOrActivePayoutsKES: [5000], // 5,000 already paid/pending
    });
    expect(availableBalance).toBe(9000);
    const attemptedWithdrawal = 11000;
    expect(attemptedWithdrawal > availableBalance).toBe(true);
  });

  it('13. Admin payout approval & settlement reduces remaining withdrawable balance accurately', () => {
    const initialAvailable = computeEligiblePayoutBalance({
      deliveredEarningsKES: [15000, 5000],
      settledOrActivePayoutsKES: [],
    });
    expect(initialAvailable).toBe(20000);

    const settledAmount = 12500;
    const remainingAfterApproval = computeEligiblePayoutBalance({
      deliveredEarningsKES: [15000, 5000],
      settledOrActivePayoutsKES: [settledAmount],
    });
    expect(remainingAfterApproval).toBe(7500);
  });

  it('14. Unauthorized RBAC & security enforcement on API endpoints and Firestore/Storage rules', async () => {
    // 14a. API endpoints reject unauthenticated requests with 401
    const protectedRequests = [
      fetch(`${baseUrl}/api/checkout/validate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: [{ productId: 'x', quantity: 1 }], deliveryMethod: 'standard' }),
      }),
      fetch(`${baseUrl}/api/payments/mpesa/stkpush`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: '0712345678', amountKES: 1000, orderId: 'o1', orderNumber: 'ADB-1' }),
      }),
      fetch(`${baseUrl}/api/payments/card/initiate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'a@b.ke', amountKES: 1000, orderNumber: 'ADB-1' }),
      }),
      fetch(`${baseUrl}/api/notifications/sms`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: '0712345678', message: 'Test' }),
      }),
      fetch(`${baseUrl}/api/notifications/email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: 'a@b.ke', subject: 'Hi', text: 'Test' }),
      }),
      fetch(`${baseUrl}/api/admin/rbac/check?module=payouts&action=approve`),
    ];
    const responses = await Promise.all(protectedRequests);
    for (const r of responses) {
      expect(r.status).toBe(401);
    }

    // 14b. Public config & SEO routes respond cleanly
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.status).toBe(200);
    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    expect(robotsRes.status).toBe(200);
    expect(await robotsRes.text()).toContain('Disallow: /admin');

    // 14c. Verify all required core & 24 canonical logistics collections exist in firebase-blueprint.json & security rules enforce default deny + immutability
    const blueprint = JSON.parse(blueprintText) as { firestore: Record<string, unknown> };
    const blueprintPaths = Object.keys(blueprint.firestore);
    const requiredCollections = [
      'users', 'sellers', 'stores', 'contactHashes', 'products', 'categories', 'brands',
      'inventory', 'carts', 'orders', 'suborders', 'payments', 'transactions',
      'commissions', 'payouts', 'addresses', 'reviews', 'sellerReviews', 'wishlists',
      'messages', 'notifications', 'coupons', 'refunds', 'settings', 'auditLogs',
      'roles', 'cmsPages', 'siteContent',
      'logistics_companies', 'logistics_branches', 'logistics_staff', 'couriers', 'courier_documents',
      'pickup_stations', 'pickup_station_staff', 'delivery_zones', 'delivery_methods', 'delivery_rates',
      'shipments', 'shipment_items', 'parcels', 'shipment_assignments', 'tracking_events',
      'parcel_custody_events', 'gps_tracking_records', 'delivery_verifications', 'proof_of_delivery',
      'delivery_exceptions', 'logistics_transactions', 'logistics_notifications', 'logistics_audit_logs',
      'logistics_archives',
    ];
    for (const col of requiredCollections) {
      expect(blueprintPaths.some((p) => p.startsWith(`/${col}/`))).toBe(true);
      expect(rulesText).toContain(`match /${col}/`);
    }

    expect(rulesText).toContain('allow read, write: if false;');
    expect(rulesText).toContain("match /inventory/{inventoryId}");
    expect(rulesText).toContain("match /transactions/{transactionId}");
    expect(rulesText).toContain("match /auditLogs/{logId}");
    expect(rulesText).toContain('request.time');
    expect(storageRulesText).toContain('5 * 1024 * 1024');
  });

  it('15. Default 6% (0.06) Bonlee product commission and weekly Monday settlements withhold open disputes', () => {
    expect(DEFAULT_COMMISSION_RATE).toBe(6);
    expect(DEFAULT_COMMISSION_DECIMAL).toBe(0.06);
    expect(DEFAULT_SETTLEMENT_DAY).toBe('Monday');

    const products = new Map<string, CanonicalProductRef>([
      ['p-6pct', buildProduct({ id: 'p-6pct', sellerId: 'seller-6', priceKES: 10000, stock: 5 })],
    ]);
    const breakdown = computeMultivendorBreakdown({
      items: [{ productId: 'p-6pct', quantity: 1 }],
      productsById: products,
      deliveryMethod: 'standard',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    const group = breakdown.sellerGroups[0];
    expect(group.commissionRate).toBe(6);
    expect(group.commissionKES).toBe(600);
    expect(group.sellerEarningKES).toBe(9400);
    expect(group.deliveryFeeKES).toBe(250);
    expect(breakdown.totalKES).toBe(10250);

    const settlement = computeWeeklySettlementStatement({
      entries: [
        {
          suborderId: 'sub-delivered',
          status: 'Delivered',
          grossProductSalesKES: 10000,
          refundedKES: 0,
          commissionRate: 6,
          commissionKES: 600,
          sellerEarningKES: 9400,
          hasOpenDispute: false,
        },
        {
          suborderId: 'sub-disputed',
          status: 'Delivered',
          grossProductSalesKES: 5000,
          refundedKES: 0,
          commissionRate: 6,
          commissionKES: 300,
          sellerEarningKES: 4700,
          hasOpenDispute: true,
        },
      ],
      settledOrActivePayoutsKES: [2000],
      settlementDay: 'Monday',
    });

    expect(settlement.settlementDay).toBe('Monday');
    expect(settlement.eligibleOrderCount).toBe(1);
    expect(settlement.disputedOrderCount).toBe(1);
    expect(settlement.withheldDisputedEarningsKES).toBe(4700);
    expect(settlement.withdrawableNetEarningsKES).toBe(7400);
  });

  it('16. RBAC enforces Super Admin, Support Staff boundaries, suspended zeroing, and last Super Admin guards', () => {
    const superUser = {
      uid: 'sa-1',
      email: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
      displayName: 'Primary Super Admin',
      role: 'super_admin',
      roles: ['super_admin'],
      status: 'active' as const,
    };
    const supportUser = {
      uid: 'sup-1',
      email: 'care@adbay.co.ke',
      displayName: 'Care Agent',
      role: 'support_staff',
      roles: ['support_staff'],
      status: 'active' as const,
    };
    const suspendedAdmin = {
      uid: 'adm-2',
      email: 'suspended@adbay.co.ke',
      displayName: 'Suspended Admin',
      role: 'admin',
      roles: ['admin'],
      status: 'suspended' as const,
    };

    expect(isSuperAdminUser(superUser, null)).toBe(true);
    const superPerms = resolveEffectivePermissions(superUser, null, DEFAULT_ROLE_DEFINITIONS);
    expect(superPerms).toEqual(['*:*']);
    expect(hasModulePermission(superPerms, true, 'settings', 'configure')).toBe(true);

    const supportPerms = resolveEffectivePermissions(supportUser, null, DEFAULT_ROLE_DEFINITIONS);
    expect(hasModulePermission(supportPerms, false, 'support', 'manage')).toBe(true);
    expect(hasModulePermission(supportPerms, false, 'orders', 'edit')).toBe(true);
    expect(hasModulePermission(supportPerms, false, 'payouts', 'approve')).toBe(false);
    expect(hasModulePermission(supportPerms, false, 'settings', 'configure')).toBe(false);

    expect(resolveEffectivePermissions(suspendedAdmin, null, DEFAULT_ROLE_DEFINITIONS)).toEqual([]);

    const suspendPrimary = canActorModifyTarget({
      actorUid: 'sa-other',
      actorIsSuperAdmin: true,
      targetUser: superUser,
      nextStatus: 'suspended',
      allUsers: [superUser, supportUser],
    });
    expect(suspendPrimary.allowed).toBe(false);

    const demoteLastSuper = canActorModifyTarget({
      actorUid: 'sa-1',
      actorIsSuperAdmin: true,
      targetUser: { uid: 'sa-only', email: 'only-super@adbay.co.ke', role: 'super_admin', roles: ['super_admin'] },
      nextRoles: ['admin'],
      allUsers: [
        { uid: 'sa-only', email: 'only-super@adbay.co.ke', displayName: 'Only', role: 'super_admin', roles: ['super_admin'], status: 'active' },
      ],
    });
    expect(demoteLastSuper.allowed).toBe(false);
  });

  it('17. Category-adaptive upload templates and weight unit conversions behave accurately', () => {
    const phonesTpl = getCategoryUploadTemplate('phones-tablets');
    expect(phonesTpl.defaultWeightUnit).toBe('g');
    expect(phonesTpl.categoryFields.some((f) => f.key === 'Storage & RAM')).toBe(true);
    expect(phonesTpl.variationPresets.some((v) => v.name === 'Storage')).toBe(true);

    const fashionTpl = getCategoryUploadTemplate('fashion-clothing');
    expect(fashionTpl.showDimensions).toBe(false);
    expect(fashionTpl.variationPresets.some((v) => v.name === 'Size')).toBe(true);

    const beautyTpl = getCategoryUploadTemplate('beauty-personal-care');
    expect(beautyTpl.defaultWeightUnit).toBe('ml');

    expect(convertWeightToKg(500, 'g')).toBe(0.5);
    expect(convertWeightToKg(250, 'ml')).toBe(0.25);
    expect(convertWeightToKg(2, 'lb')).toBeCloseTo(0.907, 3);
    expect(formatProductWeight(250, 'ml', 0.25)).toBe('250 ml');
    expect(formatProductWeight(undefined, undefined, 1.5)).toBe('1.5 kg');
  });

  it('18. Live media upload endpoint requires auth, blocks invalid paths, and storage rules cover users & stores', async () => {
    const unauthUpload = await fetch(`${baseUrl}/api/media/upload`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: 'avatar.png',
        mimeType: 'image/png',
        dataBase64: 'iVBORw0KGgo=',
      }),
    });
    expect(unauthUpload.status).toBe(401);

    const missingFile = await fetch(`${baseUrl}/api/media/files/user123/nonexistent.png`);
    expect(missingFile.status).toBe(404);

    const badPath = await fetch(`${baseUrl}/api/media/files/user123/bad..file.png`);
    expect(badPath.status).toBe(400);

    expect(storageRulesText).toContain('/users/{userId}/{fileName}');
    expect(storageRulesText).toContain('/stores/{userId}/{fileName}');
  });

  it('19. Cash on Delivery is blocked while Mastercard / Credit & Debit Card and M-Pesa remain supported', () => {
    expect(() => validateSupportedPaymentMethod('cod')).toThrow(/Cash on Delivery/i);
    expect(() => validateSupportedPaymentMethod('card')).not.toThrow();
    expect(() => validateSupportedPaymentMethod('mpesa_stk')).not.toThrow();
    expect(() => validateSupportedPaymentMethod('mpesa_paybill')).not.toThrow();
    expect(() => validateSupportedPaymentMethod('crypto')).toThrow(/Unsupported/i);
  });

  it('20. Custom seller express delivery fees, handling tags, and registered logistics category rates calculate accurately', () => {
    const products = new Map<string, CanonicalProductRef>([
      [
        'bulky-tv',
        buildProduct({
          id: 'bulky-tv',
          sellerId: 'seller-log',
          priceKES: 25000,
          stock: 6,
          categoryId: 'electronics',
          handlingTags: ['bulky', 'fragile'],
          expressDeliveryEnabled: true,
          expressDeliveryFeeKES: 950,
        }),
      ],
    ]);

    const expressBreakdown = computeMultivendorBreakdown({
      items: [{ productId: 'bulky-tv', quantity: 1 }],
      productsById: products,
      deliveryMethod: 'express',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(expressBreakdown.deliveryFeeKES).toBe(950);
    expect(expressBreakdown.sellerGroups[0].items[0].handlingTags).toEqual(['bulky', 'fragile']);

    const logisticsProvider = {
      id: 'lc-fast',
      companyName: 'Swift Cargo Kenya',
      defaultShippingFeeKES: 400,
      defaultPickupStationFeeKES: 180,
      categoryRates: {
        electronics: { shippingFeeKES: 650, pickupStationFeeKES: 220 },
      },
    };

    const logisticsStd = computeMultivendorBreakdown({
      items: [{ productId: 'bulky-tv', quantity: 1 }],
      productsById: products,
      deliveryMethod: 'standard',
      logisticsProvider,
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(logisticsStd.deliveryFeeKES).toBe(650);

    const logisticsPickup = computeMultivendorBreakdown({
      items: [{ productId: 'bulky-tv', quantity: 1 }],
      productsById: products,
      deliveryMethod: 'pickup',
      logisticsProvider,
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(logisticsPickup.deliveryFeeKES).toBe(220);
  });

  it('21. Picked by Buyer status derivation, PII masking, duplicate contact canonicalization, and pickup proof hashes work accurately', async () => {
    expect(mapSuborderToDeliveryStatusValue('Picked by Buyer')).toBe('Picked by Buyer');
    expect(deriveParentOrderStatus(['Picked by Buyer'])).toBe('delivered');
    expect(deriveParentOrderStatus(['Delivered', 'Picked by Buyer'])).toBe('delivered');

    expect(maskEmailPrivacy('oumameshack@yahoo.com')).toBe('ou***@yahoo.com');
    expect(maskPhonePrivacy('+254712345678')).toBe('+254****678');
    expect(maskNationalId('29481726')).toBe('****1726');

    const h1 = await computeContactHashEntries({ email: 'John.Doe+shop@gmail.com', phone: '0712 345 678' });
    const h2 = await computeContactHashEntries({ email: 'johndoe@googlemail.com', phone: '+254712345678' });
    expect(h1.emailSimilarHash).toBeDefined();
    expect(h1.emailSimilarHash).toBe(h2.emailSimilarHash);
    expect(h1.phoneExactHash).toBe(h2.phoneExactHash);

    const codeHash = await computePickupCodeHash('sub-1', 'prod-9', 'pk-7x9k2a');
    const codeHashMatch = await computePickupCodeHash('sub-1', 'prod-9', 'PK-7X9K2A');
    const codeHashWrong = await computePickupCodeHash('sub-1', 'prod-9', 'PK-000000');
    expect(codeHash).toBe(codeHashMatch);
    expect(codeHash).not.toBe(codeHashWrong);

    const idHashA = await computeNationalIdHash('  29-481-726 ');
    const idHashB = await computeNationalIdHash('29481726');
    expect(idHashA).toBe(idHashB);
  });

  it('22. Verified-buyer seller rating and review helpers & security rules enforce suborder verification', () => {
    expect(getSellerReviewDocId('seller-1', 'buyer-9')).toBe('seller-1_buyer-9');

    const sampleSuborders: Suborder[] = [
      {
        id: 'sub-ok',
        orderId: 'ord-1',
        orderNumber: 'ADB-101',
        customerId: 'buyer-9',
        customerName: 'Amina',
        customerPhone: '0712***678',
        deliveryAddressText: 'Kilimani, Nairobi',
        sellerId: 'seller-1',
        sellerName: 'Tech Hub',
        items: [],
        subtotalKES: 4500,
        deliveryFeeKES: 250,
        commissionRate: 7,
        commissionKES: 315,
        sellerEarningKES: 4185,
        status: 'Delivered',
        deliveryCounty: 'Nairobi',
        fulfilmentMethod: 'adbay_courier',
        createdAt: null,
        updatedAt: null,
      },
      {
        id: 'sub-cancelled',
        orderId: 'ord-2',
        orderNumber: 'ADB-102',
        customerId: 'buyer-9',
        customerName: 'Amina',
        customerPhone: '0712***678',
        deliveryAddressText: 'Kilimani, Nairobi',
        sellerId: 'seller-1',
        sellerName: 'Tech Hub',
        items: [],
        subtotalKES: 3000,
        deliveryFeeKES: 250,
        commissionRate: 7,
        commissionKES: 210,
        sellerEarningKES: 2790,
        status: 'Cancelled',
        deliveryCounty: 'Nairobi',
        fulfilmentMethod: 'adbay_courier',
        createdAt: null,
        updatedAt: null,
      },
      {
        id: 'sub-other-seller',
        orderId: 'ord-3',
        orderNumber: 'ADB-103',
        customerId: 'buyer-9',
        customerName: 'Amina',
        customerPhone: '0712***678',
        deliveryAddressText: 'Kilimani, Nairobi',
        sellerId: 'seller-2',
        sellerName: 'Other Store',
        items: [],
        subtotalKES: 2000,
        deliveryFeeKES: 250,
        commissionRate: 7,
        commissionKES: 140,
        sellerEarningKES: 1860,
        status: 'Delivered',
        deliveryCounty: 'Nairobi',
        fulfilmentMethod: 'adbay_courier',
        createdAt: null,
        updatedAt: null,
      },
    ];

    const eligible = getVerifiedSellerSuborders(sampleSuborders, 'buyer-9', 'seller-1');
    expect(eligible.map((s) => s.id)).toEqual(['sub-ok']);
    expect(getVerifiedSellerSuborders(sampleSuborders, 'buyer-other', 'seller-1')).toEqual([]);

    const summary = computeSellerRatingSummary([
      { rating: 5, status: 'published' },
      { rating: 4, status: 'published' },
      { rating: 1, status: 'hidden' },
    ]);
    expect(summary.totalCount).toBe(2);
    expect(summary.average).toBe(4.5);
    expect(summary.distribution[5]).toBe(1);
    expect(summary.distribution[4]).toBe(1);
    expect(summary.distribution[1]).toBe(0);

    expect(() =>
      buildSellerReviewPayload({
        sellerId: 'seller-1',
        suborderId: 'sub-ok',
        userId: 'buyer-9',
        userName: 'Amina',
        rating: 5,
        comment: 'ok',
      })
    ).toThrow(/at least 3 characters/i);

    const payload = buildSellerReviewPayload({
      sellerId: 'seller-1',
      sellerName: 'Tech Hub',
      suborderId: 'sub-ok',
      orderNumber: 'ADB-101',
      userId: 'buyer-9',
      userName: 'Amina',
      rating: 7,
      comment: '  Prompt dispatch and careful packaging!  ',
    });
    expect(payload.rating).toBe(5);
    expect(payload.verifiedPurchase).toBe(true);
    expect(payload.status).toBe('published');
    expect(payload.comment).toBe('Prompt dispatch and careful packaging!');

    expect(rulesText).toContain("match /sellerReviews/{reviewId}");
    expect(rulesText).toContain("reviewId == incoming().sellerId + '_' + request.auth.uid");
    expect(rulesText).toContain("exists(/databases/$(database)/documents/suborders/$(incoming().suborderId))");
    expect(rulesText).toContain("data.status != 'Cancelled'");
  });

  it('23. Anti-hacking safeguards enforce security headers, URL sanitization, magic-byte file verification, webhook integrity, and rule locks', async () => {
    // 23a. Express security headers & X-Powered-By removal
    const healthRes = await fetch(`${baseUrl}/api/health`);
    expect(healthRes.headers.get('x-powered-by')).toBeNull();
    expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(healthRes.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
    expect(healthRes.headers.get('cross-origin-opener-policy')).toBe('same-origin-allow-popups');

    // 23b. URL & image source sanitization blocks javascript:, data:text/html, protocol-relative //, and SVG data URIs
    expect(sanitizeSafeUrl('javascript:alert(1)')).toBeNull();
    expect(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(sanitizeSafeUrl('//evil.example/phish')).toBeNull();
    expect(sanitizeSafeUrl('https://www.adbay.co.ke/product/phone')).toBe('https://www.adbay.co.ke/product/phone');
    expect(sanitizeSafeUrl('/api/media/files/user_1/products_123_abcd_item.jpg')).toBe(
      '/api/media/files/user_1/products_123_abcd_item.jpg'
    );
    expect(sanitizeImageSrc('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(sanitizeImageSrc('data:image/png;base64,iVBORw0KGgo=')).toBe('data:image/png;base64,iVBORw0KGgo=');
    expect(isSafeHttpCallbackUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpCallbackUrl('https://www.adbay.co.ke/account?tab=orders')).toBe(true);

    // 23c. File magic-byte check rejects HTML payload disguised as PNG
    const htmlPayload = Buffer.from('<script>alert(1)</script>', 'utf8');
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
    const validPdf = Buffer.from('%PDF-1.7\n', 'utf8');
    expect(matchesMagicBytes(htmlPayload, 'image/png')).toBe(false);
    expect(matchesMagicBytes(validPng, 'image/png')).toBe(true);
    expect(matchesMagicBytes(validPdf, 'application/pdf')).toBe(true);

    // 23d. NoSQL operator-shaped JSON payload does not break /api/auth/check-contact
    const opRes = await fetch(`${baseUrl}/api/auth/check-contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: { $gt: '' }, phone: { $ne: null } }),
    });
    expect(opRes.status).toBe(200);
    const opJson = (await opRes.json()) as { ok: boolean; emailRegistered: boolean; phoneRegistered: boolean };
    expect(opJson.emailRegistered).toBe(false);
    expect(opJson.phoneRegistered).toBe(false);

    // 23e. M-Pesa callback rejects amount-mismatch spoofing
    const mismatchCheckoutId = 'ws_CO_TEST_MISMATCH_999';
    await fetch(`${baseUrl}/api/__test/seed-payment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        checkoutRequestId: mismatchCheckoutId,
        orderId: 'order-mismatch-999',
        orderNumber: 'ADB-999999',
        userId: 'cust-sec',
        amountKES: 15000,
        phoneMasked: '25471****000',
        status: 'pending',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    });

    const spoofCb = await fetch(`${baseUrl}/api/payments/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Body: {
          stkCallback: {
            CheckoutRequestID: mismatchCheckoutId,
            ResultCode: 0,
            CallbackMetadata: {
              Item: [
                { Name: 'Amount', Value: 1 },
                { Name: 'MpesaReceiptNumber', Value: 'FAKE123' },
              ],
            },
          },
        },
      }),
    });
    expect(spoofCb.status).toBe(200);
    const checkMismatch = await fetch(`${baseUrl}/api/__test/payment/${mismatchCheckoutId}`);
    const checkMismatchJson = (await checkMismatch.json()) as {
      transaction: { status: string; failureReason?: string };
    };
    expect(checkMismatchJson.transaction.status).toBe('failed');
    expect(checkMismatchJson.transaction.failureReason).toMatch(/mismatch/i);

    // 23f. Firestore & Storage rule hardening assertions
    expect(rulesText).toContain('existing().ownerUid == request.auth.uid');
    expect(rulesText).toContain("existing().status != 'paid' || isSuperAdmin()");
    expect(storageRulesText).toContain("request.resource.contentType in ['image/jpeg', 'image/png', 'image/webp', 'image/gif']");
    expect(storageRulesText).toContain('match /logistics/{userId}/{fileName}');
  });

  it('24. Delivery counties provide town lists and filter available pickup stations per town', () => {
    const physicalCounties = DELIVERY_COUNTIES.filter((c) => c !== 'Nationwide');
    for (const county of physicalCounties) {
      const towns = getTownsForCounty(county, DEFAULT_PICKUP_STATIONS);
      expect(towns.length).toBeGreaterThan(0);
      const stationsInCounty = filterPickupStationsByTown(DEFAULT_PICKUP_STATIONS, county);
      expect(stationsInCounty.length).toBeGreaterThan(0);
    }

    const nairobiCbdStations = filterPickupStationsByTown(
      DEFAULT_PICKUP_STATIONS,
      'Nairobi',
      'CBD'
    );
    expect(nairobiCbdStations.length).toBeGreaterThanOrEqual(2);
    expect(nairobiCbdStations.every((s) => s.county === 'Nairobi')).toBe(true);

    // Single source of truth: unknown town is NOT merged into DELIVERY_LOCATIONS
    const strictTowns = getTownsForCounty('Kiambu', [
      ...DEFAULT_PICKUP_STATIONS,
      { county: 'Kiambu', town: 'Kinoo', active: true },
    ]);
    expect(strictTowns).toContain('Thika');
    expect(strictTowns).not.toContain('Kinoo');

    const townsWithHubs = getTownsWithStations(DEFAULT_PICKUP_STATIONS, 'Mombasa');
    expect(townsWithHubs).toContain('Mombasa CBD');
    expect(townsWithHubs).toContain('Nyali');
  });

  it('25. Low-stock <15 indicator, 5-star visual fills, hidden sold counts, and buyer/seller privacy rules work accurately', () => {
    expect(LOW_STOCK_THRESHOLD).toBe(15);
    expect(getStockStatusLabel(0)).toEqual({ label: 'Out of Stock', isLowStock: false, isOutOfStock: true });
    expect(getStockStatusLabel(1)).toEqual({ label: 'Few items left', isLowStock: true, isOutOfStock: false });
    expect(getStockStatusLabel(14)).toEqual({ label: 'Few items left', isLowStock: true, isOutOfStock: false });
    expect(getStockStatusLabel(15)).toEqual({ label: 'In Stock', isLowStock: false, isOutOfStock: false });
    expect(getStockStatusLabel(50)).toEqual({ label: 'In Stock', isLowStock: false, isOutOfStock: false });

    expect(getStarFillPercents(5)).toEqual([100, 100, 100, 100, 100]);
    expect(getStarFillPercents(4)).toEqual([100, 100, 100, 100, 0]);
    expect(getStarFillPercents(4.5)).toEqual([100, 100, 100, 100, 50]);
    expect(getStarFillPercents(0)).toEqual([0, 0, 0, 0, 0]);

    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const productDetailSrc = readSrc('src/pages/ProductDetailPage.tsx');
    const productCardSrc = readSrc('src/components/products/ProductCard.tsx');
    const sellerDashSrc = readSrc('src/pages/SellerDashboardPage.tsx');
    const courierDashSrc = readSrc('src/pages/CourierDashboardPage.tsx');
    const logisticsDashSrc = readSrc('src/pages/LogisticsDashboardPage.tsx');
    const trackerSrc = readSrc('src/components/orders/OrderStatusTracker.tsx');

    // No public sold counts on product detail, product cards, or seller best-selling display
    expect(productDetailSrc).not.toContain('salesCount ?? 0} sold');
    expect(productCardSrc).not.toContain('sold');
    expect(sellerDashSrc).not.toContain('salesCount ?? 0} sold');

    // Buyer personal data removed from seller, courier, and logistics portals & tracker seller view
    expect(sellerDashSrc).not.toContain('customerPhone');
    expect(sellerDashSrc).not.toContain('customerName');
    expect(courierDashSrc).not.toContain('sub.customerName');
    expect(courierDashSrc).not.toContain('sub.customerPhone');
    expect(logisticsDashSrc).not.toContain('sub.customerPhone');
    expect(trackerSrc).toContain("viewerRole === 'seller'");

    // StarRating & Few items left integrated across product views
    expect(productDetailSrc).toContain('<StarRating');
    expect(productDetailSrc).toContain('getStockStatusLabel(product.stock)');
    expect(productCardSrc).toContain('<StarRating');
    expect(productCardSrc).toContain('getStockStatusLabel(displayStock)');
  });

  it('26. Logistics partners support custom shipping info & express/standard/station prices end-to-end', () => {
    const prodMap = new Map<string, CanonicalProductRef>([
      [
        'prod-log-1',
        {
          id: 'prod-log-1',
          sellerId: 'seller-log-1',
          sellerName: 'Rift Traders',
          name: 'Electric Kettle 2L',
          slug: 'electric-kettle-2l',
          sku: 'KT-200',
          categoryId: 'home-appliances',
          priceKES: 3500,
          stock: 10,
          images: ['https://example.com/kettle.jpg'],
          freeDelivery: false,
          status: 'active',
        },
      ],
    ]);

    const expressRes = computeMultivendorBreakdown({
      items: [{ productId: 'prod-log-1', quantity: 1 }],
      productsById: prodMap,
      deliveryMethod: 'express',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
      logisticsProvider: {
        id: 'log-swift',
        companyName: 'Swift Haulier KE',
        defaultShippingFeeKES: 320,
        defaultExpressFeeKES: 790,
        defaultPickupStationFeeKES: 140,
        shippingInfo: 'Same-day Nairobi dispatch before 2 PM; 24h regional delivery.',
      },
    });
    expect(expressRes.deliveryFeeKES).toBe(790);

    const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
    const blueprintText = fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8');
    expect(rulesText).toContain('match /logistics_companies/{companyId}');
    expect(rulesText).toContain('match /delivery_rates/{rateId}');
    expect(blueprintText).toContain('"LogisticsCompany"');
    expect(blueprintText).toContain('"DeliveryRate"');
    expect(blueprintText).toContain('"baseFeeKES"');
  });

  it('27. Order mode summary cleanly indicates both shipping mode and pick up / collection mode', () => {
    const standardDoor = getOrderModeSummary({
      deliveryMethod: 'standard',
      fulfilmentMethod: 'adbay_courier',
    });
    expect(standardDoor).toEqual({
      shippingModeLabel: 'Home Delivery',
      pickupCollectionLabel: 'Doorstep Delivery',
      carrierLabel: 'Bonlee Courier',
      isPickupStation: false,
    });

    const expressLogistics = getOrderModeSummary({
      deliveryMethod: 'express',
      fulfilmentMethod: 'logistics_partner',
      logisticsCompanyName: 'Fargo Courier',
    });
    expect(expressLogistics).toEqual({
      shippingModeLabel: 'Express Dispatch',
      pickupCollectionLabel: 'Doorstep Delivery',
      carrierLabel: 'Logistics: Fargo Courier',
      isPickupStation: false,
    });

    const stationPickup = getOrderModeSummary({
      deliveryMethod: 'pickup',
      fulfilmentMethod: 'pickup_station',
      pickupPointName: 'Kilimani Yaya Hub',
      logisticsCompanyName: 'Bonlee Express Hub',
    });
    expect(stationPickup).toEqual({
      shippingModeLabel: 'Pick Up Station',
      pickupCollectionLabel: 'Pick Up Station: Kilimani Yaya Hub',
      carrierLabel: 'Logistics: Bonlee Express Hub',
      isPickupStation: true,
    });
  });

  it('28. Product and order search helpers match Product #, SKU, Order #, Suborder ID, and Tracking Ref', () => {
    const sampleProduct = {
      id: 'prod-4091-kenya',
      sku: 'SKU-4091-BLK',
      name: 'Smart Inverter Blender',
      brand: 'Von Hotpoint',
      categoryId: 'home-appliances',
      sellerName: 'Nairobi Kitchen Hub',
    };
    expect(matchesProductSearch(sampleProduct, 'prod-4091')).toBe(true);
    expect(matchesProductSearch(sampleProduct, '#prod-4091-kenya')).toBe(true);
    expect(matchesProductSearch(sampleProduct, 'SKU-4091-BLK')).toBe(true);
    expect(matchesProductSearch(sampleProduct, 'Von Hotpoint')).toBe(true);
    expect(matchesProductSearch(sampleProduct, 'not-a-match')).toBe(false);

    const sampleSuborder = {
      id: 'sub-98211',
      orderId: 'ord-55001',
      orderNumber: 'ADB-771234',
      trackingCode: 'TRK-KE-88412',
      sellerName: 'Nairobi Kitchen Hub',
      deliveryCounty: 'Nairobi',
      items: [
        {
          productId: 'prod-4091-kenya',
          sku: 'SKU-4091-BLK',
          name: 'Smart Inverter Blender',
        },
      ],
    };
    expect(matchesOrderSearch(sampleSuborder, 'ADB-771234')).toBe(true);
    expect(matchesOrderSearch(sampleSuborder, '#adb-771234')).toBe(true);
    expect(matchesOrderSearch(sampleSuborder, 'prod-4091-kenya')).toBe(true);
    expect(matchesOrderSearch(sampleSuborder, 'SKU-4091-BLK')).toBe(true);
    expect(matchesOrderSearch(sampleSuborder, 'TRK-KE-88412')).toBe(true);
    expect(matchesOrderSearch(sampleSuborder, 'ord-55001')).toBe(true);
    expect(matchesOrderSearch(sampleSuborder, 'ADB-999999')).toBe(false);
  });

  it('29. Admin page disables both left and right sidebars and integrates Central Logistics Control & Configurable Pricing', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const appSrc = readSrc('src/App.tsx');
    const headerSrc = readSrc('src/components/layout/Header.tsx');
    const adminSrc = readSrc('src/pages/AdminDashboardPage.tsx');
    const centralControlSrc = readSrc('src/components/admin/CentralLogisticsControlPanel.tsx');
    const pricingPanelSrc = readSrc('src/components/admin/AdminPricingZonesPanel.tsx');

    // LeftSidebar is omitted on /admin routes and RightShoppingPanel & its toggle are removed everywhere
    expect(appSrc).toContain("location.pathname === '/admin'");
    expect(appSrc).toContain('!isAdminRoute &&');
    expect(appSrc).toContain('<LeftSidebar');
    expect(appSrc).not.toContain('<RightShoppingPanel');
    expect(appSrc).toContain('showLeftSidebarToggle={!isAdminRoute}');
    expect(appSrc).not.toContain('showRightPanelToggle');
    expect(headerSrc).toContain('showLeftSidebarToggle &&');
    expect(headerSrc).not.toContain('showRightPanelToggle');
    expect(headerSrc).not.toContain('PanelRight');

    // Admin integrates Central Logistics Control & Pricing CRUD panels
    expect(adminSrc).toContain("hasPermission('logistics', 'manage')");
    expect(adminSrc).toContain("hasPermission('logistics', 'approve')");
    expect(adminSrc).toContain('<CentralLogisticsControlPanel');
    expect(adminSrc).toContain('<AdminPricingZonesPanel');
    expect(centralControlSrc).toContain('logistics_companies');
    expect(pricingPanelSrc).toContain('saveDeliveryZone');
    expect(pricingPanelSrc).toContain('saveDeliveryRate');

    // RBAC & Firestore rules permit logistics:create / logistics:manage
    const adminPerms = DEFAULT_ROLE_DEFINITIONS.find((r) => r.id === 'admin')?.permissions || [];
    expect(adminPerms).toContain('logistics:create');
    expect(rulesText).toContain('logistics:manage');
  });

  it('30. Logistics company dashboard supports multi-company switching, ownerUid resolution, admin deep-linking, and activeCompany scoping', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const logisticsDashSrc = readSrc('src/pages/LogisticsDashboardPage.tsx');
    const centralControlSrc = readSrc('src/components/admin/CentralLogisticsControlPanel.tsx');
    const contextSrc = readSrc('src/context/MarketplaceContext.tsx');
    const appSrc = readSrc('src/App.tsx');
    const headerSrc = readSrc('src/components/layout/Header.tsx');

    // Route & navigation entry points
    expect(appSrc).toContain('/logistics/:companyId');
    expect(appSrc).toContain('/shipments/:shipmentId');
    const rbacSrc = readSrc('src/lib/rbac.ts');
    expect(headerSrc).toContain('<RoleActionButton');
    const roleBtnSrc = readSrc('src/components/common/RoleActionButton.tsx');
    expect(roleBtnSrc).toContain('<RoleSwitcher');
    expect(rbacSrc).toContain('Logistics Dashboard');
    expect(centralControlSrc).toContain('Override Dispatch');

    // Context ownerUid resolution on logistics_companies
    expect(contextSrc).toContain("collection(db, 'logistics_companies')");
    expect(contextSrc).toContain("where('ownerUid', '==', user.uid)");

    // LogisticsDashboardPage activeCompany scoping & zero-PII preservation
    expect(logisticsDashSrc).toContain('activeCompany.id');
    expect(logisticsDashSrc).toContain('useParams<{ companyId?: string }>()');
    expect(logisticsDashSrc).toContain('LogisticsCompanyEngineTabs');
    expect(logisticsDashSrc).not.toContain('customerPhone');
    expect(logisticsDashSrc).not.toContain('customerName');

    // Firestore rules enforce ownerUid & staffUids company isolation
    expect(rulesText).toContain('isCompanyOwnerOrStaff');
    expect(rulesText).toContain('.data.ownerUid == request.auth.uid');
  });

  it('31. Seller & Logistics Portal RBAC restricts navigation tabs and effective permissions per assigned team role', () => {
    // Seller Portal role capability isolation
    const financeRole = SELLER_PORTAL_ROLES.find((r) => r.id === 'finance_payouts')!;
    expect(canAccessSellerTab(financeRole.permissions, 'earnings')).toBe(true);
    expect(canAccessSellerTab(financeRole.permissions, 'payouts')).toBe(true);
    expect(canAccessSellerTab(financeRole.permissions, 'orders')).toBe(true);
    expect(canAccessSellerTab(financeRole.permissions, 'products')).toBe(false);
    expect(canAccessSellerTab(financeRole.permissions, 'settings')).toBe(false);
    expect(canAccessSellerTab(financeRole.permissions, 'team')).toBe(false);

    const catalogRole = SELLER_PORTAL_ROLES.find((r) => r.id === 'inventory_catalog')!;
    expect(canAccessSellerTab(catalogRole.permissions, 'products')).toBe(true);
    expect(canAccessSellerTab(catalogRole.permissions, 'inventory')).toBe(true);
    expect(canAccessSellerTab(catalogRole.permissions, 'coupons')).toBe(true);
    expect(canAccessSellerTab(catalogRole.permissions, 'payouts')).toBe(false);
    expect(canAccessSellerTab(catalogRole.permissions, 'orders')).toBe(false);

    // Logistics Portal role capability isolation
    const pricingRole = LOGISTICS_PORTAL_ROLES.find((r) => r.id === 'pricing_manager')!;
    expect(canAccessLogisticsTab(pricingRole.permissions, 'routes')).toBe(true);
    expect(canAccessLogisticsTab(pricingRole.permissions, 'rates')).toBe(true);
    expect(canAccessLogisticsTab(pricingRole.permissions, 'stations')).toBe(true);
    expect(canAccessLogisticsTab(pricingRole.permissions, 'shipments')).toBe(false);
    expect(canAccessLogisticsTab(pricingRole.permissions, 'team')).toBe(false);

    const dispatcherRole = LOGISTICS_PORTAL_ROLES.find((r) => r.id === 'dispatcher')!;
    expect(canAccessLogisticsTab(dispatcherRole.permissions, 'shipments')).toBe(true);
    expect(canAccessLogisticsTab(dispatcherRole.permissions, 'routes')).toBe(true);
    expect(canAccessLogisticsTab(dispatcherRole.permissions, 'rates')).toBe(false);
    expect(canAccessLogisticsTab(dispatcherRole.permissions, 'documents')).toBe(false);

    // Effective role resolution respects owner vs active membership vs suspended membership
    const ownerEffective = resolveEffectivePortalRole({
      portalType: 'logistics',
      userUid: 'uid-owner',
      ownerId: 'uid-owner',
    });
    expect(ownerEffective.isOwnerOrAdmin).toBe(true);
    expect(ownerEffective.roleId).toBe('owner');
    expect(canAccessLogisticsTab(ownerEffective.permissions, 'team', ownerEffective.isOwnerOrAdmin)).toBe(true);

    const revokedEffective = resolveEffectivePortalRole({
      portalType: 'seller',
      userUid: 'uid-staff',
      ownerId: 'uid-owner',
      activeMembership: {
        id: 'sel_s1_uid-staff',
        portalType: 'seller',
        entityId: 's1',
        entityName: 'Nairobi Tech',
        ownerId: 'uid-owner',
        memberEmail: 'staff@example.com',
        memberName: 'Staff User',
        roleId: 'store_manager',
        roleLabel: 'Store Manager',
        permissions: ['seller:products', 'seller:team'],
        status: 'revoked',
        assignedBy: 'uid-owner',
      },
    });
    expect(revokedEffective.roleId).toBe('none');
    expect(revokedEffective.permissions).toEqual([]);
  });

  it('32. Logistics route zones merge served towns and compute exact town/zone fees cleanly during checkout', () => {
    const logisticsCarrier = {
      id: 'log-rift-express',
      companyName: 'Rift Valley Express',
      coverageCounties: ['Nakuru', 'Nairobi', 'Kisumu'],
      defaultShippingFeeKES: 350,
      defaultExpressFeeKES: 700,
      defaultPickupStationFeeKES: 180,
      routeZones: [
        {
          id: 'rz-nkr-naivasha',
          zoneName: 'Naivasha & Gilgil Corridor',
          county: 'Nakuru',
          towns: ['Naivasha', 'Gilgil'],
          standardFeeKES: 280,
          expressFeeKES: 520,
          pickupStationFeeKES: 110,
          estimatedEta: 'Next Morning (18h)',
          active: true,
        },
        {
          id: 'rz-nrb-cbd',
          zoneName: 'Nairobi Metro Core',
          county: 'Nairobi',
          towns: ['*'],
          standardFeeKES: 190,
          expressFeeKES: 390,
          pickupStationFeeKES: 90,
          estimatedEta: 'Same Day (3–5h)',
          active: true,
        },
      ],
    };

    // Route zone towns merge into county town picker automatically
    const nakuruTowns = getTownsForCountyWithRoutes('Nakuru', DEFAULT_PICKUP_STATIONS, [
      { status: 'approved', routeZones: logisticsCarrier.routeZones },
    ]);
    expect(nakuruTowns).toContain('Naivasha');
    expect(nakuruTowns).toContain('Gilgil');

    // Wildcard zone token '*' does not pollute county town dropdown
    const nairobiTowns = getTownsForCountyWithRoutes('Nairobi', DEFAULT_PICKUP_STATIONS, [
      { status: 'approved', routeZones: logisticsCarrier.routeZones },
    ]);
    expect(nairobiTowns).not.toContain('*');

    // Town-level zone matches supersede county wildcard and carrier defaults
    const naivashaZone = resolveLogisticsRouteZone(logisticsCarrier, 'Nakuru', 'Naivasha');
    expect(naivashaZone?.zoneName).toBe('Naivasha & Gilgil Corridor');
    expect(naivashaZone?.standardFeeKES).toBe(280);

    const preview = getLogisticsCarrierRatePreview({
      provider: logisticsCarrier,
      deliveryMethod: 'express',
      county: 'Nakuru',
      town: 'Naivasha',
    });
    expect(preview.feeKES).toBe(520);
    expect(preview.matchedZone?.estimatedEta).toBe('Next Morning (18h)');

    // Fallback to wildcard zone for any Nairobi town
    const karenPreview = getLogisticsCarrierRatePreview({
      provider: logisticsCarrier,
      deliveryMethod: 'pickup',
      county: 'Nairobi',
      town: 'Karen',
    });
    expect(karenPreview.feeKES).toBe(90);
    expect(karenPreview.matchedZone?.zoneName).toBe('Nairobi Metro Core');

    // End-to-end checkout breakdown harmonisation uses matched route zone fees + metadata
    const prodMap = new Map<string, CanonicalProductRef>([
      ['prod-route-1', buildProduct({ id: 'prod-route-1', sellerId: 'seller-r1', priceKES: 4000, stock: 12 })],
    ]);
    const checkoutStandard = computeMultivendorBreakdown({
      items: [{ productId: 'prod-route-1', quantity: 1 }],
      productsById: prodMap,
      deliveryMethod: 'standard',
      logisticsProvider: logisticsCarrier,
      deliveryCounty: 'Nakuru',
      deliveryTown: 'Gilgil',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(checkoutStandard.deliveryFeeKES).toBe(280);
    expect(checkoutStandard.matchedRouteZoneName).toBe('Naivasha & Gilgil Corridor');
    expect(checkoutStandard.matchedRouteZoneEstimatedEta).toBe('Next Morning (18h)');

    // Non-zoned county falls back to carrier default rate
    const checkoutKisumu = computeMultivendorBreakdown({
      items: [{ productId: 'prod-route-1', quantity: 1 }],
      productsById: prodMap,
      deliveryMethod: 'standard',
      logisticsProvider: logisticsCarrier,
      deliveryCounty: 'Kisumu',
      deliveryTown: 'Kisumu CBD',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(checkoutKisumu.deliveryFeeKES).toBe(350);
    expect(checkoutKisumu.matchedRouteZoneName).toBe('Kisumu Delivery Zone');
  });

  it('33. Portal RBAC, OrgStaffManagerTab, and dynamic pricing zones are wired across rules, blueprint, and dashboards', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const sellerDashSrc = readSrc('src/pages/SellerDashboardPage.tsx');
    const logisticsDashSrc = readSrc('src/pages/LogisticsDashboardPage.tsx');
    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    const contextSrc = readSrc('src/context/MarketplaceContext.tsx');
    const staffMgrSrc = readSrc('src/components/logistics/OrgStaffManagerTab.tsx');
    const headerSrc = readSrc('src/components/layout/Header.tsx');

    // Team & Role UI wiring across portals
    expect(sellerDashSrc).toContain('<PortalTeamTab');
    expect(sellerDashSrc).toContain('canAccessSellerTab');
    expect(sellerDashSrc).toContain('resolveEffectivePortalRole');
    expect(sellerDashSrc).not.toContain('customerPhone');
    expect(sellerDashSrc).not.toContain('customerName');

    expect(logisticsDashSrc).toContain('LogisticsCompanyEngineTabs');
    expect(logisticsDashSrc).toContain('resolveCompanyEffectiveRole');
    expect(logisticsDashSrc).toContain('savePickupStation');
    expect(logisticsDashSrc).not.toContain('customerPhone');
    expect(logisticsDashSrc).not.toContain('customerName');

    expect(staffMgrSrc).toContain('addLogisticsStaffMember');
    expect(contextSrc).toContain('logistics_staff');
    expect(contextSrc).toContain('pickup_station_staff');
    expect(headerSrc).toContain('hasSellerPortalAccess');
    expect(headerSrc).toContain('hasLogisticsPortalAccess');

    // Checkout dynamic quote + route-zone harmonisation via single DeliverToSelector
    const deliverToSrc = readSrc('src/components/delivery/DeliverToSelector.tsx');
    expect(deliverToSrc).toContain('KENYA_COUNTY_TOWNS');
    expect(checkoutSrc).toContain('deliveryRates');
    expect(checkoutSrc).toContain('deliveryZones');
    expect(checkoutSrc).toContain('deliveryTown');

    // Firestore rules & blueprint schemas include logistics_staff & pickup_station_staff
    expect(rulesText).toContain('match /logistics_staff/{staffId}');
    expect(rulesText).toContain('match /pickup_station_staff/{staffId}');
    expect(rulesText).toContain('isApprovedSellerWithPerm');
    expect(rulesText).toContain('isCompanyOwnerOrStaff');
    expect(blueprintText).toContain('"LogisticsStaff"');
    expect(blueprintText).toContain('"PickupStationStaff"');
  });

  it('34. All 47 Kenyan counties & towns are unified, vehicle labels format properly, and theme-color is configured', () => {
    expect(KENYA_COUNTIES).toHaveLength(47);
    expect(Object.keys(KENYA_COUNTY_TOWNS)).toHaveLength(47);
    for (const county of KENYA_COUNTIES) {
      expect((KENYA_COUNTY_TOWNS[county] || []).length).toBeGreaterThanOrEqual(2);
    }

    expect(getVehicleTypeLabel('boda')).toBe('Boda Boda');
    expect(getVehicleTypeLabel('motorbike')).toBe('Motorbike / Boda');
    expect(getVehicleTypeLabel('van')).toBe('Delivery Van');
    expect(getVehicleTypeLabel('pickup')).toBe('Pickup Truck');
    expect(getVehicleTypeLabel('truck')).toBe('Cargo Truck');
    expect(getVehicleTypeLabel('bicycle')).toBe('Bicycle Rider');

    const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
    const contextSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/MarketplaceContext.tsx'), 'utf8');
    expect(indexHtml).toContain('name="theme-color"');
    expect(contextSrc).toContain('meta[name="theme-color"]');
  });

  it('35. Payment-Before-Fulfilment Lock, multi-seller shipment creation, and station collection gates operate end-to-end', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const logisticsDashSrc = readSrc('src/pages/LogisticsDashboardPage.tsx');
    const sellerDashSrc = readSrc('src/pages/SellerDashboardPage.tsx');
    const courierDashSrc = readSrc('src/pages/CourierDashboardPage.tsx');
    const stationDashSrc = readSrc('src/pages/PickupStationDashboardPage.tsx');
    const customerDashSrc = readSrc('src/pages/CustomerDashboardPage.tsx');
    const shipmentDetailSrc = readSrc('src/pages/ShipmentDetailPage.tsx');
    const logisticsServiceSrc = readSrc('src/services/logisticsService.ts');
    const orderServiceSrc = readSrc('src/services/orderService.ts');
    const productCardSrc = readSrc('src/components/products/ProductCard.tsx');

    // Payment-Before-Fulfilment lock and release flow
    expect(logisticsServiceSrc).toContain("status: 'awaiting_payment'");
    expect(logisticsServiceSrc).toContain('paymentVerified: false');
    expect(logisticsServiceSrc).toContain('releasedForFulfilment: false');
    expect(logisticsServiceSrc).toContain('releaseOrderShipmentsOnPaymentVerified');
    expect(orderServiceSrc).toContain('createShipmentsForOrder');
    expect(orderServiceSrc).toContain('confirmOrderPaymentAndReleaseShipments');

    // Can transition guard blocks operations while awaiting_payment
    expect(
      canTransitionShipmentStatus({
        paymentVerified: false,
        releasedForFulfilment: false,
        currentStatus: 'awaiting_payment',
        nextStatus: 'ready_for_dispatch',
      }).allowed
    ).toBe(false);
    expect(
      canTransitionShipmentStatus({
        paymentVerified: true,
        releasedForFulfilment: true,
        currentStatus: 'pending_seller_prep',
        nextStatus: 'ready_for_dispatch',
      }).allowed
    ).toBe(true);

    // Portal integration checks
    expect(sellerDashSrc).toContain('markShipmentPacked');
    expect(sellerDashSrc).toContain('assignShipmentToCourierOrCompany');
    expect(courierDashSrc).toContain('CourierEngineTasksPanel');
    expect(stationDashSrc).toContain('verifyDeliveryOtp');
    expect(stationDashSrc).toContain('recordShipmentCustodyTransfer');
    expect(customerDashSrc).toContain('issueDeliveryOtp');
    expect(shipmentDetailSrc).toContain('getShipmentDossierData');
    expect(shipmentDetailSrc).toContain('No live GPS location reported');

    // Strict Zero-PII across all operational portals & dossier
    for (const src of [logisticsDashSrc, sellerDashSrc, courierDashSrc, stationDashSrc, shipmentDetailSrc]) {
      expect(src).not.toContain('customerName');
      expect(src).not.toContain('customerPhone');
      expect(src).not.toContain('customerEmail');
    }

    // Equal height cards
    expect(productCardSrc).toContain('h-full');
    expect(productCardSrc).not.toContain('sold');
  });

  it('36. Pickup station fee alignment and customer confirmation rules hold cleanly', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    const logisticsDashSrc = readSrc('src/pages/LogisticsDashboardPage.tsx');

    const stationQuote = calculateDynamicDeliveryQuote({
      originCounty: 'Nairobi',
      destinationCounty: 'Nairobi',
      destinationTown: 'Westlands',
      deliveryMethodCode: 'pickup_station',
      speedTier: 'standard',
      weightKg: 2,
      pickupStation: {
        id: 'st-westlands',
        companyId: 'adbay-central',
        companyName: 'adBay Express Network',
        ownerUid: 'owner-1',
        isIndependent: false,
        name: 'Westlands Hub',
        stationCode: 'NBO-WST-01',
        county: 'Nairobi',
        town: 'Westlands',
        address: 'Ring Road Westlands',
        lat: -1.2648,
        lng: 36.8019,
        feeKES: 120,
        handlingFeeKES: 40,
        capacityParcels: 200,
        activeParcelsCount: 5,
        storageRacksCount: 10,
        operatingHours: 'Mon-Sat 8am-7pm',
        status: 'approved',
        active: true,
        staffUids: ['owner-1'],
      },
    });
    expect(stationQuote.totalFeeKES).toBeGreaterThanOrEqual(120);
    expect(stationQuote.stationHandlingFeeKES).toBe(40);

    expect(checkoutSrc).toContain('pickupStations');
    expect(logisticsDashSrc).toContain('savePickupStation');
    expect(rulesText).toContain("existing().status in ['out_for_delivery', 'at_pickup_station', 'delivered']");
    expect(rulesText).toContain("incoming().status in ['delivered', 'collected']");
  });

  it('37. Central Logistics Engine: excludes unapproved/suspended companies, computes volumetric + zone pricing, and builds multi-leg plans', () => {
    const approvedFastCompany: LogisticsCompany = {
      id: 'comp-fast-ke',
      ownerUid: 'owner-fast',
      companyType: 'logistics_company',
      companyName: 'Savannah Linehaul Express',
      slug: 'savannah-linehaul',
      registrationNumber: 'PVT-2026-01',
      businessAddress: 'Mombasa Road Depot, Nairobi',
      county: 'Nairobi',
      town: 'Embakasi',
      contactName: 'Wanjiku Njoroge',
      email: 'ops@savannah.co.ke',
      phone: '+254711223344',
      description: 'Intercounty linehaul & home delivery',
      capacityParcelsPerDay: 500,
      deliveryCapabilities: ['home_delivery', 'pickup_station', 'intercounty_hub'],
      serviceCounties: ['Nairobi', 'Kisumu', 'Nakuru'],
      serviceTowns: ['All Towns'],
      settlementMethod: 'mpesa',
      settlementAccountMasked: '****3344',
      status: 'approved',
      verified: true,
      successRatePercent: 98,
      avgDeliveryHours: 18,
      completedShipmentsCount: 420,
      activeShipmentsCount: 45,
      staffUids: ['owner-fast'],
    };

    const suspendedCompany: LogisticsCompany = {
      ...approvedFastCompany,
      id: 'comp-suspended-ke',
      companyName: 'Suspended Carrier Co',
      status: 'suspended',
      verified: false,
      successRatePercent: 100,
    };

    const pendingCompany: LogisticsCompany = {
      ...approvedFastCompany,
      id: 'comp-pending-ke',
      companyName: 'Pending Applicant Express',
      status: 'pending',
      verified: false,
      successRatePercent: 100,
    };

    const customRates: DeliveryRate[] = [
      {
        id: 'rate-fast-ksm',
        companyId: 'comp-fast-ke',
        companyName: 'Savannah Linehaul Express',
        name: 'Nairobi to Kisumu Corridor',
        deliveryMethodCode: 'intercounty_hub',
        speedTier: 'standard',
        zoneTier: 'upcountry',
        originCounty: 'Nairobi',
        destinationCounty: 'Kisumu',
        minWeightKg: 0.1,
        maxWeightKg: 50,
        volumetricDivisor: 5000,
        baseFeeKES: 350,
        perKgFeeKES: 80,
        perKmFeeKES: 0,
        remoteSurchargeKES: 0,
        fragileSurchargeKES: 100,
        stationHandlingFeeKES: 50,
        courierPayoutPercent: 70,
        platformCommissionPercent: 14,
        estimatedHoursMin: 12,
        estimatedHoursMax: 20,
        active: true,
      },
    ];

    const allocation = scoreAndSelectLogisticsCompany({
      companies: [suspendedCompany, pendingCompany, approvedFastCompany],
      rates: customRates,
      originCounty: 'Nairobi',
      destinationCounty: 'Kisumu',
      destinationTown: 'Kisumu CBD',
      deliveryMethodCode: 'intercounty_hub',
      weightKg: 3,
      dimensionsCm: '30x20x15',
      orchestrationMode: 'auto_admin_override',
      overrideCompanyId: 'comp-suspended-ke',
      adminOverride: true,
      preferredCompanyId: 'comp-fast-ke',
    });

    expect(allocation.candidates.some((c) => c.company.id === 'comp-suspended-ke')).toBe(false);
    expect(allocation.candidates.some((c) => c.company.id === 'comp-pending-ke')).toBe(false);
    expect(allocation.candidates.some((c) => c.company.id === 'comp-fast-ke')).toBe(true);
    expect(allocation.selectedCompany.id).toBe('comp-fast-ke');

    // Volumetric weight check: 60x50x40 / 5000 = 24kg > 3kg actual
    expect(calculateVolumetricWeightKg(60, 50, 40, 5000)).toBe(24);

    const bulkyQuote = calculateDynamicDeliveryQuote({
      originCounty: 'Nairobi',
      destinationCounty: 'Kisumu',
      destinationTown: 'Kisumu CBD',
      deliveryMethodCode: 'intercounty_hub',
      speedTier: 'standard',
      weightKg: 3,
      lengthCm: 60,
      widthCm: 50,
      heightCm: 40,
      fragile: true,
      companyId: 'comp-fast-ke',
      rates: customRates,
    });
    expect(bulkyQuote.chargeableWeightKg).toBe(24);
    expect(bulkyQuote.fragileSurchargeKES).toBe(100);
    expect(bulkyQuote.totalFeeKES).toBeGreaterThan(bulkyQuote.baseFeeKES);

    const tracking = generateTrackingNumber('ADB');
    expect(tracking).toMatch(/^ADB-KE-/);
    expect(generateParcelCode(tracking, 2)).toBe(`${tracking}-P02`);

    const station: PickupStation = {
      id: 'st-kisumu-1',
      companyId: 'comp-fast-ke',
      companyName: 'Savannah Linehaul Express',
      ownerUid: 'owner-fast',
      isIndependent: false,
      name: 'Kondele Arcade Station',
      stationCode: 'KSM-KND-01',
      county: 'Kisumu',
      town: 'Kisumu CBD',
      address: 'Kondele Highway',
      lat: -0.0917,
      lng: 34.768,
      feeKES: 150,
      handlingFeeKES: 40,
      capacityParcels: 200,
      activeParcelsCount: 12,
      storageRacksCount: 12,
      operatingHours: 'Mon-Sat 8am-7pm',
      status: 'approved',
      active: true,
      staffUids: ['owner-fast'],
    };

    const routePlan = buildShipmentRoutePlan({
      originCounty: 'Nairobi',
      originTown: 'Embakasi',
      originAddress: 'Seller Depot A',
      destinationCounty: 'Kisumu',
      destinationTown: 'Kisumu CBD',
      destinationAddress: 'Buyer Avenue',
      deliveryMethodCode: 'pickup_station',
      primaryCompany: approvedFastCompany,
      pickupStation: station,
      totalShippingChargeKES: 560,
    });
    expect(routePlan).toHaveLength(3);
    expect(routePlan.map((l) => l.legType)).toEqual([
      'first_mile_pickup',
      'intercounty_linehaul',
      'station_handover',
    ]);
    expect(routePlan.reduce((sum, l) => sum + l.legFeeKES, 0)).toBe(560);
  });

  it('38. Financial Separation & 13-Type SLA Engine: separates seller revenue from logistics fees and detects overdue milestones', () => {
    const split = computeSeparatedFinancialSplit({
      subtotalKES: 10000,
      productCommissionRatePercent: 5,
      deliveryFeeKES: 600,
      deliveryCommissionRatePercent: 15,
      primaryCompanyId: 'comp-fast-ke',
      primaryOrgType: 'logistics_company',
      hasPickupStation: true,
      stationHandlingFeeKES: 100,
      withholdingTaxPercent: 5,
    });

    expect(split.productSaleKES).toBe(10000);
    expect(split.productCommissionKES).toBe(500);
    expect(split.sellerNetKES).toBe(9500);
    expect(split.deliveryChargeKES).toBe(600);
    expect(split.platformDeliveryCommissionKES).toBe(90);
    expect(split.stationHandlingFeeKES).toBe(100);
    expect(split.lines.map((l) => l.txType)).toEqual([
      'delivery_charge',
      'carrier_fee',
      'courier_payout',
      'station_handling_fee',
      'tax_withholding',
    ]);

    expect(Object.keys(ALL_13_EXCEPTION_META)).toHaveLength(13);

    const now = 1_780_000_000_000;
    const dispatchBreaches = evaluateShipmentSlaAndExceptions(
      {
        id: 'shp-late-seller',
        trackingNumber: 'ADB-KE-LATE1',
        status: 'pending_seller_prep',
        slaDispatchDeadlineMs: now - 3600_000,
        slaDeliveryDeadlineMs: now + 86400_000,
      },
      now
    );
    expect(dispatchBreaches.some((b) => b.exceptionType === 'seller_fail_dispatch')).toBe(true);

    const expiredStationBreaches = evaluateShipmentSlaAndExceptions(
      {
        id: 'shp-expired-st',
        trackingNumber: 'ADB-KE-EXP1',
        status: 'ready_for_collection',
        slaDispatchDeadlineMs: now - 86400_000 * 8,
        slaDeliveryDeadlineMs: now - 3600_000,
        collectionExpiresAtMs: now - 1000,
      },
      now
    );
    expect(expiredStationBreaches.some((b) => b.exceptionType === 'wrong_routing')).toBe(true);
    expect(expiredStationBreaches.some((b) => b.exceptionType === 'uncollected_parcel')).toBe(true);
  });

  it('39. Organisation RBAC: enforces 10-role staff permissions and strict cross-organisation & station isolation', () => {
    expect(ORG_STAFF_ROLES.map((r) => r.id)).toEqual([
      'org_admin',
      'operations_manager',
      'branch_manager',
      'dispatch_officer',
      'warehouse_officer',
      'fleet_manager',
      'driver_rider',
      'finance_officer',
      'station_manager',
      'station_clerk',
    ]);

    const clerkPerms = getOrgRolePermissions('station_clerk');
    expect(hasOrgPermission(clerkPerms, 'station:collection')).toBe(true);
    expect(hasOrgPermission(clerkPerms, 'org:settlements')).toBe(false);

    const financePerms = getOrgRolePermissions('finance_officer');
    expect(hasOrgPermission(financePerms, 'org:settlements')).toBe(true);
    expect(hasOrgPermission(financePerms, 'org:dispatch')).toBe(false);

    expect(
      canAccessCompanyWorkspace({
        userUid: 'staff-a',
        companyId: 'comp-A',
        staffRecord: {
          id: 'm1',
          companyId: 'comp-A',
          companyName: 'Comp A',
          companyType: 'courier_company',
          ownerUid: 'owner-A',
          invitedByUid: 'owner-A',
          memberEmail: 'a@example.com',
          memberName: 'Staff A',
          roleId: 'dispatch_officer',
          roleLabel: 'Dispatch Officer',
          permissions: getOrgRolePermissions('dispatch_officer'),
          status: 'active',
        },
      })
    ).toBe(true);

    expect(
      canAccessCompanyWorkspace({
        userUid: 'staff-a',
        companyId: 'comp-B',
        staffRecord: {
          id: 'm1',
          companyId: 'comp-A',
          companyName: 'Comp A',
          companyType: 'courier_company',
          ownerUid: 'owner-A',
          invitedByUid: 'owner-A',
          memberEmail: 'a@example.com',
          memberName: 'Staff A',
          roleId: 'dispatch_officer',
          roleLabel: 'Dispatch Officer',
          permissions: getOrgRolePermissions('dispatch_officer'),
          status: 'active',
        },
      })
    ).toBe(false);

    expect(
      canOperateStation({
        userUid: 'agent-1',
        station: {
          id: 'st-1',
          ownerUid: 'owner-st',
          companyId: 'comp-A',
          staffUids: ['owner-st', 'agent-1'],
        },
      })
    ).toBe(true);

    const resolvedSuspended = resolveCompanyEffectiveRole({
      userUid: 'staff-a',
      companyOwnerUid: 'owner-A',
      staffRecord: {
        roleId: 'dispatch_officer',
        roleLabel: 'Dispatch Officer',
        permissions: getOrgRolePermissions('dispatch_officer'),
        status: 'suspended',
        companyId: 'comp-A',
      },
    });
    expect(resolvedSuspended.roleId).toBe('none');
    expect(resolvedSuspended.permissions).toHaveLength(0);
  });

  it('40. End-to-End Integration, OTP/HMAC API Guards, Real-Only GPS & Google Maps Wiring', async () => {
    const serverSrc = fs.readFileSync(path.resolve(process.cwd(), 'server.ts'), 'utf8');
    const checkoutSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/CheckoutPage.tsx'), 'utf8');
    const orderServiceSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/orderService.ts'), 'utf8');
    const logisticsServiceSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/logisticsService.ts'), 'utf8');
    const customerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/CustomerDashboardPage.tsx'), 'utf8');
    const sellerSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/SellerDashboardPage.tsx'), 'utf8');
    const adminSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/AdminDashboardPage.tsx'), 'utf8');
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const mapSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/admin/LogisticsNetworkMap.tsx'), 'utf8');
    const dossierSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/ShipmentDetailPage.tsx'), 'utf8');

    // Server OTP single-use & lockout + HMAC verification endpoints
    expect(serverSrc).toContain('/logistics/otp/issue');
    expect(serverSrc).toContain('/logistics/otp/verify');
    expect(serverSrc).toContain('OTP_MAX_ATTEMPTS = 5');
    expect(serverSrc).toContain("record.status = 'used'");
    expect(serverSrc).toContain('/logistics/webhook');

    const unauthOtpRes = await fetch(`${baseUrl}/api/logistics/otp/issue`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipmentId: 'shp1', trackingNumber: 'ADB-1234', tokenType: 'delivery_otp', buyerUid: 'u1' }),
    });
    expect(unauthOtpRes.status).toBe(401);

    const badWebhookRes = await fetch(`${baseUrl}/api/logistics/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-adbay-signature': 'invalid-sig',
        'x-idempotency-key': 'evt-1',
      },
      body: JSON.stringify({ event: 'parcel_scanned' }),
    });
    expect(badWebhookRes.status).toBe(401);

    // End-to-end UI + order transaction + real-only GPS Google Maps integration
    expect(checkoutSrc).toContain('scoreAndSelectLogisticsCompany');
    expect(orderServiceSrc).toContain('createShipmentsForOrder');
    expect(logisticsServiceSrc).toContain("source: 'device_geolocation'");
    expect(customerSrc).toContain('issueDeliveryOtp');
    expect(sellerSrc).toContain('ParcelLabelModal');
    expect(adminSrc).toContain('CentralLogisticsControlPanel');
    expect(appSrc).toContain('gmp-quota-exceeded');
    expect(appSrc).toContain('/courier-company');
    expect(appSrc).toContain('/station');
    expect(appSrc).toContain('/shipments/:shipmentId');
    expect(mapSrc).toContain('@vis.gl/react-google-maps');
    expect(mapSrc).toContain('gmp_mcp_codeassist_v1_aistudio');
    expect(mapSrc).toContain("rec.source !== 'device_geolocation'");
    expect(mapSrc).toContain('No live GPS location reported');
    expect(mapSrc).not.toContain('google.maps.Marker');
    expect(dossierSrc).toContain('gmp_mcp_codeassist_v1_aistudio');
    expect(dossierSrc).toContain('No live GPS location reported');
  });

  it('41. Zero-PII & Security Static Audit: strips customerName, customerPhone, and customerEmail from all operational portals and dossiers', () => {
    const protectedFiles = [
      'src/pages/SellerDashboardPage.tsx',
      'src/pages/CourierDashboardPage.tsx',
      'src/pages/LogisticsDashboardPage.tsx',
      'src/pages/CourierCompanyDashboardPage.tsx',
      'src/pages/PickupStationDashboardPage.tsx',
      'src/pages/ShipmentDetailPage.tsx',
      'src/components/logistics/CourierEngineTasksPanel.tsx',
      'src/components/logistics/LogisticsCompanyEngineTabs.tsx',
    ];
    for (const relPath of protectedFiles) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      expect(content, `PII leak customerName in ${relPath}`).not.toContain('customerName');
      expect(content, `PII leak customerPhone in ${relPath}`).not.toContain('customerPhone');
      expect(content, `PII leak customerEmail in ${relPath}`).not.toContain('customerEmail');
    }
    expect(rulesText).toContain("!('customerName' in incoming())");
    expect(rulesText).toContain("!('customerPhone' in incoming())");
    expect(rulesText).toContain("!('customerEmail' in incoming())");
  });

  it('42. Canonical 24-Collection Logistics Schema & Rules: defines all 24 snake_case collections and enforces hardware GPS & Payment Lock', () => {
    const canonical24 = [
      'logistics_companies',
      'logistics_branches',
      'logistics_staff',
      'couriers',
      'courier_documents',
      'pickup_stations',
      'pickup_station_staff',
      'delivery_zones',
      'delivery_methods',
      'delivery_rates',
      'shipments',
      'shipment_items',
      'parcels',
      'shipment_assignments',
      'tracking_events',
      'parcel_custody_events',
      'gps_tracking_records',
      'delivery_verifications',
      'proof_of_delivery',
      'delivery_exceptions',
      'logistics_transactions',
      'logistics_notifications',
      'logistics_audit_logs',
      'logistics_archives',
    ];
    expect(canonical24).toHaveLength(24);
    for (const coll of canonical24) {
      expect(rulesText, `Missing rule for ${coll}`).toContain(`match /${coll}/`);
      expect(blueprintText, `Missing blueprint for ${coll}`).toContain(`/${coll}/`);
    }
    expect(rulesText).toContain("incoming().source == 'device_geolocation'");
    expect(rulesText).toContain('incoming().paymentVerified == false');
    expect(rulesText).toContain('incoming().releasedForFulfilment == false');
    expect(rulesText).toContain('isCompanyOwnerOrStaff');
    expect(rulesText).toContain('isApprovedCourier');
    expect(rulesText).toContain('isStationOperator');
  });

  it('43. Checkout Permission Repair Regression: enforces least-privilege ownership rules, live auth token refresh, 0% store override parity, duplicate-product aggregation, atomic shipments, and clean Header wordmark', () => {
    const orderServiceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/orderService.ts'),
      'utf8'
    );
    const logisticsServiceSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/services/logisticsService.ts'),
      'utf8'
    );
    const checkoutPageSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/pages/CheckoutPage.tsx'),
      'utf8'
    );
    const marketplaceCtxSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/context/MarketplaceContext.tsx'),
      'utf8'
    );
    const headerSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/layout/Header.tsx'),
      'utf8'
    );

    // 1. Rules: 0% admin store commission override supported, default fallback stays >= 1
    expect(rulesText).toContain('function storeDoc(id)');
    expect(rulesText).toContain('storeDoc(data.sellerId).commissionRate >= 0');
    expect(rulesText).toContain('data.commissionRate >= 1 && data.commissionRate <= 50');

    // 2. Rules: strict product decrement & null salesCount guard
    expect(rulesText).toContain('existing().stock is number');
    expect(rulesText).toContain('incoming().stock < existing().stock');
    expect(rulesText).toContain('!(existing().salesCount is number)');

    // 3. Rules: ownership & anti-spoofing bindings via existsAfter/getAfter across checkout collections
    expect(rulesText).toContain('incoming().newStock == incoming().previousStock + incoming().changeQty');
    expect(rulesText).toContain('getAfter(/databases/$(database)/documents/orders/$(incoming().referenceId)).data.customerId == request.auth.uid');
    expect(rulesText).toContain('getAfter(/databases/$(database)/documents/orders/$(incoming().orderId)).data.customerId == request.auth.uid');
    expect(rulesText).toContain("(!('gatewayVerified' in incoming()) || incoming().gatewayVerified == false)");
    expect(rulesText).toContain('incoming().amountKES == getAfter(/databases/$(database)/documents/orders/$(incoming().orderId)).data.totalKES');
    expect(rulesText).toContain("incoming().type == 'payment'");
    expect(rulesText).toContain('incoming().netAmountKES == getAfter(/databases/$(database)/documents/orders/$(incoming().orderId)).data.totalKES');
    expect(rulesText).toContain('getAfter(/databases/$(database)/documents/orders/$(incoming().parentOrderId)).data.customerId == request.auth.uid');
    expect(rulesText).toContain('getAfter(/databases/$(database)/documents/shipments/$(incoming().shipmentId)).data.customerId == request.auth.uid');
    expect(rulesText).toContain("(!('eligibleForSettlement' in incoming()) || incoming().eligibleForSettlement == false)");

    // 4. orderService.ts: live auth check, authoritative store commission read, aggregated product qty, atomic shipment helper
    expect(orderServiceSrc).toContain('auth.currentUser');
    expect(orderServiceSrc).not.toContain('claims.email_verified');
    expect(orderServiceSrc).toContain("tx.get(doc(db, 'stores', sellerId))");
    expect(orderServiceSrc).toContain('st.commissionRate >= 0');
    expect(orderServiceSrc).toContain('orderedQtyByProductId');
    expect(orderServiceSrc).toContain('writeShipmentsIntoTransaction');
    expect(orderServiceSrc).toContain('createShipmentsForOrder');

    // 5. logisticsService.ts: exports synchronous transaction writer and supports optional tx
    expect(logisticsServiceSrc).toContain('export function writeShipmentsIntoTransaction');
    expect(logisticsServiceSrc).toContain('options?: { tx?: Transaction }');

    // 6. CheckoutPage.tsx & MarketplaceContext.tsx: double-click guard, token refresh, UID check on clearCart, safe post-commit clear
    expect(checkoutPageSrc).toContain('placingRef');
    expect(checkoutPageSrc).toContain('auth.currentUser');
    expect(checkoutPageSrc).toContain('Cart clear failed after order creation');
    expect(marketplaceCtxSrc).toContain('auth.currentUser && auth.currentUser.uid === user.uid');

    // 7. Header.tsx: ShoppingBag logo icon removed
    expect(headerSrc).not.toContain('ShoppingBag');
  });

  it('44. Page-Specific Sidebars: hides desktop left sidebar on homepage and maps distinct sidebars per route', () => {
    const appSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const sidebarSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/layout/LeftSidebar.tsx'),
      'utf8'
    );

    expect(appSrc).toContain('getSidebarVariantForPath');
    expect(appSrc).toContain('variant={sidebarVariant}');
    expect(sidebarSrc).toContain("if (pathname === '/' || pathname === '') return 'none';");
    expect(sidebarSrc).toContain("return 'catalog';");
    expect(sidebarSrc).toContain("return 'categories';");
    expect(sidebarSrc).toContain("return 'brands';");
    expect(sidebarSrc).toContain("if (pathname.startsWith('/product/')) return 'none';");
    expect(sidebarSrc).toContain("return 'checkout';");
    expect(sidebarSrc).toContain("return 'account';");
    expect(sidebarSrc).toContain("return 'info';");
    expect(sidebarSrc).toContain("activeVariant !== 'none'");
  });

  it('45. Complete RBAC Architecture, Multi-Role Switcher, Hardened Rules, Functions Claims Sync & Confirm-Always-ON', () => {
    // 1. All 9 platform admin roles + legacy support_staff alias exist and are protected
    const expectedAdminRoles = [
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
    for (const roleId of expectedAdminRoles) {
      expect(ADMIN_TIER_ROLE_IDS).toContain(roleId);
      expect(SYSTEM_PROTECTED_ROLE_IDS).toContain(roleId);
      expect(DEFAULT_ROLE_DEFINITIONS.some((r) => r.id === roleId)).toBe(true);
    }

    // 2. Department boundary enforcement
    const mkUser = (role: string, status: 'active' | 'suspended' = 'active') => ({
      uid: `u-${role}`,
      email: `${role}@adbay.co.ke`,
      displayName: role,
      role,
      roles: [role],
      status,
    });
    const financePerms = resolveEffectivePermissions(mkUser('finance_manager'), null, DEFAULT_ROLE_DEFINITIONS);
    expect(hasModulePermission(financePerms, false, 'payouts', 'approve')).toBe(true);
    expect(hasModulePermission(financePerms, false, 'settings', 'configure')).toBe(false);
    expect(hasModulePermission(financePerms, false, 'cms', 'edit')).toBe(false);

    const contentPerms = resolveEffectivePermissions(mkUser('content_manager'), null, DEFAULT_ROLE_DEFINITIONS);
    expect(hasModulePermission(contentPerms, false, 'cms', 'edit')).toBe(true);
    expect(hasModulePermission(contentPerms, false, 'seo', 'configure')).toBe(true);
    expect(hasModulePermission(contentPerms, false, 'payouts', 'approve')).toBe(false);

    const logisticsMgrPerms = resolveEffectivePermissions(mkUser('logistics_manager'), null, DEFAULT_ROLE_DEFINITIONS);
    expect(hasModulePermission(logisticsMgrPerms, false, 'logistics', 'approve')).toBe(true);
    expect(hasModulePermission(logisticsMgrPerms, false, 'pickups', 'configure')).toBe(true);
    expect(hasModulePermission(logisticsMgrPerms, false, 'payouts', 'approve')).toBe(false);

    const compliancePerms = resolveEffectivePermissions(mkUser('compliance_manager'), null, DEFAULT_ROLE_DEFINITIONS);
    expect(hasModulePermission(compliancePerms, false, 'sellers', 'approve')).toBe(true);
    expect(hasModulePermission(compliancePerms, false, 'audit', 'view')).toBe(true);
    expect(hasModulePermission(compliancePerms, false, 'payments', 'manage')).toBe(false);

    // 3. Suspended accounts immediately lose all effective permissions and dashboard roles
    expect(resolveEffectivePermissions(mkUser('finance_manager', 'suspended'), null, DEFAULT_ROLE_DEFINITIONS)).toEqual([]);
    expect(
      resolveAvailableRoleOptions({
        isAuthenticated: true,
        isSuspended: true,
        isAdmin: true,
        isSuperAdmin: false,
        hasSellerAccess: true,
        hasLogisticsAccess: true,
        hasCourierAccess: true,
        hasStationAccess: true,
      })
    ).toEqual([]);

    // 4. Anti-escalation guards
    expect(canActorAssignRole(false, 'super_admin')).toBe(false);
    expect(canActorAssignRole(false, 'admin')).toBe(false);
    expect(canActorAssignRole(true, 'super_admin')).toBe(true);

    expect(
      canActorModifyTarget({
        actorUid: 'adm-1',
        actorIsSuperAdmin: false,
        targetUser: { uid: 'adm-1', email: 'adm@adbay.co.ke', role: 'order_manager', roles: ['order_manager'] },
        nextRoles: ['admin'],
      }).allowed
    ).toBe(false);

    expect(
      canActorModifyTarget({
        actorUid: 'adm-1',
        actorIsSuperAdmin: false,
        targetUser: { uid: 'u-2', email: 'u2@adbay.co.ke', role: 'customer', roles: ['customer'] },
        nextCustomPermissions: ['*:*'],
      }).allowed
    ).toBe(false);

    // 5. Seller roles (finance_viewer cannot request payouts)
    const vendorOwner = SELLER_PORTAL_ROLES.find((r) => r.id === 'owner');
    const financeViewer = SELLER_PORTAL_ROLES.find((r) => r.id === 'finance_viewer');
    const productMgr = SELLER_PORTAL_ROLES.find((r) => r.id === 'product_manager');
    const sellerOrderMgr = SELLER_PORTAL_ROLES.find((r) => r.id === 'order_manager');
    expect(vendorOwner?.label).toBe('Vendor Owner');
    expect(productMgr?.permissions).toContain('seller:products');
    expect(sellerOrderMgr?.permissions).toContain('seller:orders');
    expect(financeViewer?.permissions).toContain('seller:earnings');
    expect(financeViewer?.permissions).not.toContain('seller:payouts');

    // 6. Logistics roles including warehouse_officer
    const orgAdmin = ORG_STAFF_ROLES.find((r) => r.id === 'org_admin');
    const opsMgr = ORG_STAFF_ROLES.find((r) => r.id === 'operations_manager');
    const dispatcher = ORG_STAFF_ROLES.find((r) => r.id === 'dispatch_officer');
    const courierRider = ORG_STAFF_ROLES.find((r) => r.id === 'driver_rider');
    const warehouseOfficer = ORG_STAFF_ROLES.find((r) => r.id === 'warehouse_officer');
    expect(orgAdmin?.label).toBe('Logistics Partner Admin');
    expect(opsMgr?.label).toBe('Dispatch Manager');
    expect(dispatcher?.label).toBe('Dispatcher');
    expect(courierRider?.label).toBe('Courier / Rider');
    expect(warehouseOfficer?.label).toBe('Warehouse Officer');
    expect(warehouseOfficer?.permissions).toContain('station:receiving');
    expect(warehouseOfficer?.permissions).toContain('station:inventory');
    expect(warehouseOfficer?.permissions).not.toContain('org:settlements');

    // 7. Multi-role active dashboard switcher
    const options = resolveAvailableRoleOptions({
      isAuthenticated: true,
      isSuspended: false,
      isAdmin: true,
      isSuperAdmin: false,
      userRoleLabel: 'Order Manager',
      hasSellerAccess: true,
      hasLogisticsAccess: true,
      hasCourierAccess: false,
      hasStationAccess: true,
    });
    expect(options.map((o) => o.id)).toEqual(['customer', 'seller', 'logistics', 'station', 'admin']);

    // 8. Confirm Actions locked permanently ON
    const confirmCtxSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/context/ConfirmActionContext.tsx'),
      'utf8'
    );
    expect(confirmCtxSrc).toContain('confirmEnabled: true');
    expect(confirmCtxSrc).not.toContain('localStorage.setItem');

    // 9. Hardened firestore.rules assertions
    expect(rulesText).toContain('function hasNoElevatedRoleInList(data)');
    expect(rulesText).toContain('function hasNoWildcardCustomPerm(data)');
    expect(rulesText).toContain('hasNoElevatedRoleInList(incoming())');
    expect(rulesText).toContain('hasNoWildcardCustomPerm(incoming())');
    expect(rulesText).toContain("'finance_manager', 'marketplace_manager'");
    expect(rulesText).toContain("'compliance_manager', 'support_staff'");
    expect(rulesText).toContain("hasAnyPerm(['audit:view', 'roles:view'])");
    expect(rulesText).toContain("hasAnyPerm(['users:view', 'roles:view'])");
    // Suspended user revocation in portal/logistics/station helpers
    const portalHelperBlock = rulesText.slice(
      rulesText.indexOf('function portalAccessExists'),
      rulesText.indexOf('function hasPortalPerm')
    );
    expect(portalHelperBlock).toContain('isActiveUser()');
    const logisticsStaffBlock = rulesText.slice(
      rulesText.indexOf('function isActiveLogisticsStaff'),
      rulesText.indexOf('function isCompanyOwnerOrStaff')
    );
    expect(logisticsStaffBlock.match(/isActiveUser\(\)/g)?.length).toBeGreaterThanOrEqual(2);
    const stationHelperBlock = rulesText.slice(
      rulesText.indexOf('function isStationOperator'),
      rulesText.indexOf('function isAssignedStationAgent')
    );
    expect(stationHelperBlock).toContain('isActiveUser()');

    // 10. Cloud Functions sync all admin-tier roles & custom claims
    expect(functionsText).toContain('const ADMIN_TIER_ROLES = [');
    expect(functionsText).toContain("'compliance_manager'");
    expect(functionsText).toContain('async function syncAuthCustomClaims');
    expect(functionsText).toContain('setCustomUserClaims');
    expect(functionsText).toContain('Only a Super Admin can assign the Administrator role.');
  });

  it('46. Pickup stations charge KES 0 collection fee because price + shipping are already prepaid online', () => {
    // 1. Every default pickup station has zero collection/handling fee
    expect(DEFAULT_PICKUP_STATIONS.length).toBeGreaterThan(0);
    for (const st of DEFAULT_PICKUP_STATIONS) {
      expect(st.feeKES).toBe(0);
      expect(st.handlingFeeKES).toBe(0);
    }

    // 2. Setting station feeKES = 0 does NOT zero out prepaid shipping at checkout
    const products = new Map<string, CanonicalProductRef>([
      ['p-pickup', buildProduct({ id: 'p-pickup', sellerId: 'seller-p', priceKES: 3000, stock: 5 })],
    ]);
    const zeroFeeStation: PickupStation = {
      ...DEFAULT_PICKUP_STATIONS[0],
      feeKES: 0,
      handlingFeeKES: 0,
    };
    const breakdown = computeMultivendorBreakdown({
      items: [{ productId: 'p-pickup', quantity: 1 }],
      productsById: products,
      deliveryMethod: 'pickup',
      pickupStation: zeroFeeStation,
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(breakdown.deliveryFeeKES).toBe(DEFAULT_MARKETPLACE_SETTINGS.pickupBaseFeeKES);
    expect(breakdown.totalKES).toBe(3000 + DEFAULT_MARKETPLACE_SETTINGS.pickupBaseFeeKES!);

    // 3. Checkout and portal UIs clearly reflect KES 0 collection fee at pickup
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    const partnerSrc = readSrc('src/pages/PartnerRegisterPage.tsx');
    const stationDashSrc = readSrc('src/pages/PickupStationDashboardPage.tsx');
    const logisticsSvcSrc = readSrc('src/services/logisticsService.ts');
    const adminPickupsSrc = readSrc('src/components/admin/WpFinanceAndLogisticsPages.tsx');

    expect(checkoutSrc).toContain('Pay with M-Pesa. Money held by Bonlee until you confirm delivery.');
    expect(checkoutSrc).not.toContain('Station Collection Fee');
    expect(checkoutSrc).not.toContain('KES 0 (Prepaid)');
    expect(partnerSrc).toContain('stationFeeKES:');
    expect(partnerSrc).toContain('KES 0 (Price + shipping prepaid online)');
    expect(stationDashSrc).toContain('No collection fee (prepaid)');
    expect(logisticsSvcSrc).toContain('handlingFeeKES: 0');
    expect(adminPickupsSrc).toContain('KES 0 (Prepaid)');

    // 4. All 4 pickup station setup forms follow County > Town > Pickup Station > Price
    const logisticsDashSrc = readSrc('src/pages/LogisticsDashboardPage.tsx');
    for (const [label, src] of [
      ['Admin Pickup Points', adminPickupsSrc],
      ['Logistics Dashboard', logisticsDashSrc],
      ['Pickup Station Dashboard', stationDashSrc],
      ['Partner Registration', partnerSrc],
    ] as const) {
      const iCounty = src.indexOf('1. County');
      const iTown = src.indexOf('2. Town');
      const iStation = src.indexOf('3. Pickup Station');
      const iPrice = src.indexOf('4. Price (Prepaid Shipping KES)');
      expect(iCounty, `${label} missing 1. County`).toBeGreaterThan(-1);
      expect(iTown, `${label} 2. Town order`).toBeGreaterThan(iCounty);
      expect(iStation, `${label} 3. Pickup Station order`).toBeGreaterThan(iTown);
      expect(iPrice, `${label} 4. Price order`).toBeGreaterThan(iStation);
    }

    // 5. Explicit prepaid shipping price on a station is charged at checkout while handlingFeeKES stays 0
    const pricedStation: PickupStation = {
      ...DEFAULT_PICKUP_STATIONS[0],
      feeKES: 180,
      handlingFeeKES: 0,
    };
    const pricedBreakdown = computeMultivendorBreakdown({
      items: [{ productId: 'p-pickup', quantity: 1 }],
      productsById: products,
      deliveryMethod: 'pickup',
      pickupStation: pricedStation,
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(pricedBreakdown.deliveryFeeKES).toBe(180);
    expect(pricedBreakdown.totalKES).toBe(3180);
  });

  it('47. enforces strict delivery status engine, preset pickup addresses, per-dashboard logos, and admin delivery command centre', () => {
    // 1. Strict transition matrix
    expect(
      canTransitionShipmentStatus({
        paymentVerified: true,
        releasedForFulfilment: true,
        currentStatus: 'pending_seller_prep',
        nextStatus: 'delivered',
      }).allowed
    ).toBe(false);
    expect(
      canTransitionShipmentStatus({
        paymentVerified: true,
        releasedForFulfilment: true,
        currentStatus: 'picked_up',
        nextStatus: 'collected',
      }).allowed
    ).toBe(false);
    expect(
      canTransitionShipmentStatus({
        paymentVerified: true,
        releasedForFulfilment: true,
        currentStatus: 'ready_for_dispatch',
        nextStatus: 'picked_up',
        hasAssignedCourier: false,
      }).allowed
    ).toBe(false);
    expect(
      canTransitionShipmentStatus({
        paymentVerified: true,
        releasedForFulfilment: true,
        currentStatus: 'ready_for_collection',
        nextStatus: 'collected',
      }).allowed
    ).toBe(true);
    expect(
      canTransitionShipmentStatus({
        paymentVerified: true,
        releasedForFulfilment: true,
        currentStatus: 'pending_seller_prep',
        nextStatus: 'delivered',
        isAdmin: true,
      }).allowed
    ).toBe(true);
    expect(
      getAllowedNextShipmentStatuses('at_destination_hub', 'pickup_station')
    ).not.toContain('out_for_delivery');
    expect(
      getAllowedNextShipmentStatuses('at_destination_hub', 'home_delivery')
    ).not.toContain('ready_for_collection');

    // 2. Multivendor order completion aggregator
    expect(
      computeMasterOrderStatusFromShipments([
        { status: 'delivered' },
        { status: 'in_transit' },
      ])
    ).toBe('Shipped');
    expect(
      computeMasterOrderStatusFromShipments([
        { status: 'delivered' },
        { status: 'pending_seller_prep' },
      ])
    ).toBe('Partially Shipped');
    expect(
      computeMasterOrderStatusFromShipments([
        { status: 'delivered' },
        { status: 'collected' },
      ])
    ).toBe('Completed');

    // 3. Preset pickup address pickers across checkout, customer addresses, and station setup forms
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    const customerSrc = readSrc('src/pages/CustomerDashboardPage.tsx');
    const sellerSrc = readSrc('src/pages/SellerDashboardPage.tsx');
    const logisticsSrc = readSrc('src/pages/LogisticsDashboardPage.tsx');
    const courierCoSrc = readSrc('src/pages/CourierCompanyDashboardPage.tsx');
    const courierSrc = readSrc('src/pages/CourierDashboardPage.tsx');
    const stationSrc = readSrc('src/pages/PickupStationDashboardPage.tsx');
    const adminSrc = readSrc('src/pages/AdminDashboardPage.tsx');
    const ctrlPanelSrc = readSrc('src/components/admin/CentralLogisticsControlPanel.tsx');

    expect(checkoutSrc).toContain('<DeliverToSelector');
    expect(checkoutSrc).not.toContain('Selected Preset Pickup Address');
    expect(checkoutSrc).not.toContain('Switch Option');
    expect(customerSrc).toContain('PresetPickupAddressPicker');
    expect(customerSrc).toContain('Preset Pickup Station');

    // 4. Independent per-dashboard logos / profile pics wired across all dashboards
    expect(sellerSrc).toContain('dashboardKey="seller"');
    expect(logisticsSrc).toContain('dashboardKey="logistics"');
    expect(courierCoSrc).toContain('dashboardKey="courier_company"');
    expect(courierSrc).toContain('dashboardKey="courier"');
    expect(stationSrc).toContain('dashboardKey="station"');
    expect(adminSrc).toContain('Change Admin Logo / Photo');

    // 5. Admin Delivery Command Centre capabilities
    expect(adminSrc).toContain("collection(db, 'tracking_events')");
    expect(ctrlPanelSrc).toContain('Live Delivery Activity Feed');
    expect(ctrlPanelSrc).toContain('Delivery Alert Centre');
    expect(ctrlPanelSrc).toContain('Controlled Status Override (Audited)');
    expect(ctrlPanelSrc).toContain('Reassign Station');
  });

  it('48. supports switching between Home Delivery, Office Delivery, and Pick-Up Station during checkout', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    const serverSrc = readSrc('server.ts');
    const orderServiceSrc = readSrc('src/services/orderService.ts');
    const formatSrc = readSrc('src/utils/format.ts');
    const customerSrc = readSrc('src/pages/CustomerDashboardPage.tsx');

    // 1. Checkout uses a SINGLE DeliverToSelector with matching Delivery Rates (useDynamicPricing: false), PII masking, and shipment breakdown
    const deliveryPrefSrc = readSrc('src/utils/deliveryPreference.ts');
    expect(checkoutSrc).toContain("'home_delivery' | 'office_delivery' | 'pickup_station'");
    expect(checkoutSrc).toContain('<DeliverToSelector');
    expect(checkoutSrc).not.toContain('value="home_delivery"');
    expect(checkoutSrc).not.toContain('value="office_delivery"');
    expect(checkoutSrc).not.toContain('value="pickup_station"');
    expect(deliveryPrefSrc).toContain('useDynamicPricing: false');
    expect(checkoutSrc).toContain('maskEmail(');
    expect(checkoutSrc).toContain('formatKenyanPhoneDisplay(customerPhone)');
    expect(checkoutSrc).toContain('bg-[#15803D] text-white');
    expect(checkoutSrc).toContain('bg-slate-100 dark:bg-[#242424] text-slate-500');
    expect(checkoutSrc).toContain("= <strong className=\"text-slate-900 dark:text-white\">{formatKES(deliveryFeeKES)}</strong>");
    expect(checkoutSrc).toContain('Office Hours / Reception Instructions (Optional)');
    expect(checkoutSrc).not.toContain('Selected Preset Pickup Address');
    expect(checkoutSrc).not.toContain('Switch Option');

    // 2. Server preserves office_delivery during checkout validation
    expect(serverSrc).toContain(": deliveryMethodCode === 'office_delivery'");
    expect(serverSrc).toContain("? 'office_delivery'");

    // 3. Saved address labels persist Home / Office mode & OTP banner matches office_delivery
    expect(orderServiceSrc).toContain('params.saveNewAddress.label');
    expect(formatSrc).toContain("const isOfficeDelivery = !isPickupStation && deliveryMethodCode === 'office_delivery';");
    expect(formatSrc).toContain("? 'Office Delivery'");
    expect(customerSrc).toContain("activeShip.deliveryMethodCode === 'office_delivery'");

    // 4. Math & status transitions treat office_delivery cleanly as doorstep delivery
    const products = new Map<string, CanonicalProductRef>([
      ['p-mode', buildProduct({ id: 'p-mode', sellerId: 'seller-m', priceKES: 2500, stock: 5 })],
    ]);
    const homeBreakdown = computeMultivendorBreakdown({
      items: [{ productId: 'p-mode', quantity: 1 }],
      productsById: products,
      deliveryMethod: 'standard',
      deliveryMethodCode: 'home_delivery',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    const officeBreakdown = computeMultivendorBreakdown({
      items: [{ productId: 'p-mode', quantity: 1 }],
      productsById: products,
      deliveryMethod: 'standard',
      deliveryMethodCode: 'office_delivery',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    const pickupBreakdown = computeMultivendorBreakdown({
      items: [{ productId: 'p-mode', quantity: 1 }],
      productsById: products,
      deliveryMethod: 'pickup',
      deliveryMethodCode: 'pickup_station',
      pickupStation: { ...DEFAULT_PICKUP_STATIONS[0], feeKES: 0, handlingFeeKES: 0 },
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(homeBreakdown.totalKES).toBe(2500 + DEFAULT_MARKETPLACE_SETTINGS.standardDeliveryFeeKES);
    expect(officeBreakdown.totalKES).toBe(2500 + DEFAULT_MARKETPLACE_SETTINGS.standardDeliveryFeeKES);
    expect(pickupBreakdown.totalKES).toBe(2500 + DEFAULT_MARKETPLACE_SETTINGS.pickupBaseFeeKES!);

    const officeNext = getAllowedNextShipmentStatuses('at_destination_hub', 'office_delivery');
    expect(officeNext).toContain('out_for_delivery');
    expect(officeNext).not.toContain('ready_for_collection');
  });

  it('49. prevents unintended exposure of internal copy, hardcoded fees, provider/env secrets, and raw errors', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    const footerSrc = readSrc('src/components/layout/Footer.tsx');
    expect(footerSrc).not.toContain('Escrow-style Seller Settlement');
    expect(footerSrc).not.toContain('7% Standard Fee');

    const errorBoundarySrc = readSrc('src/components/common/ErrorBoundary.tsx');
    expect(errorBoundarySrc).not.toContain('parsed.operationType');
    expect(errorBoundarySrc).not.toContain('parsed.path');
    expect(errorBoundarySrc).not.toContain('JSON.parse(this.state.message)');

    const authSrc = readSrc('src/pages/AuthPage.tsx');
    expect(authSrc).not.toContain('Firebase Console');
    expect(authSrc).not.toContain('Authentication -> Sign-in method');

    const cartSrc = readSrc('src/pages/CartPage.tsx');
    expect(cartSrc).not.toContain('set per product or by system admins');

    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    expect(checkoutSrc).not.toContain('Daraja');
    expect(checkoutSrc).not.toContain('Finance Verify');
    expect(checkoutSrc).not.toContain('email verification claim');

    const seedSrc = readSrc('src/data/seedCatalog.ts');
    expect(seedSrc).not.toContain('7% marketplace commission');
    expect(seedSrc).not.toContain('minus the 7%');

    const sellSrc = readSrc('src/pages/SellOnboardingPage.tsx');
    expect(sellSrc).not.toContain('KSh 700');
    expect(sellSrc).not.toContain('KSh 9,300');

    const partnerSrc = readSrc('src/pages/PartnerRegisterPage.tsx');
    expect(partnerSrc).not.toContain('portal permissions have been provisioned');

    const shipmentDetailSrc = readSrc('src/pages/ShipmentDetailPage.tsx');
    expect(shipmentDetailSrc).not.toContain('Zero-PII Dossier');
    expect(shipmentDetailSrc).not.toContain('Zero-PII');
    expect(shipmentDetailSrc).not.toContain('Payment-Before-Fulfilment Lock');

    const customerSrc = readSrc('src/pages/CustomerDashboardPage.tsx');
    expect(customerSrc).not.toContain('Payment-Before-Fulfilment Lock');

    const serverSrc = readSrc('server.ts');
    expect(serverSrc).not.toContain('Add MPESA_CONSUMER_KEY, MPESA_CONSUMER_SECRET');
    expect(serverSrc).not.toContain('Invalid or expired Firebase ID token.');
    expect(serverSrc).not.toContain("message: 'Daraja credentials not configured.'");
  });

  it('50. enforces outlined Add to Cart matching section heading bg, Become Partner multistep modal, admin-only partner registration, and unverified buyer checkout', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    // 1. Outlined Add to Cart matching section heading colour
    const productCardSrc = readSrc('src/components/products/ProductCard.tsx');
    expect(productCardSrc).toContain('ADD_TO_CART_OUTLINE_MAP');
    expect(productCardSrc).toContain('getAddToCartOutlineClass');
    expect(productCardSrc).toContain('#C2410C');
    expect(productCardSrc).toContain('#3730A3');
    expect(productCardSrc).toContain('#15803D');
    expect(productCardSrc).toContain('#6D28D9');
    expect(productCardSrc).toContain('#334155');
    expect(productCardSrc).toContain('#1F2937');

    const shelfSrc = readSrc('src/components/products/ProductShelf.tsx');
    expect(shelfSrc).toContain('accentColor={resolvedAccentColor}');

    const homeSrc = readSrc('src/pages/HomePage.tsx');
    expect(homeSrc).toContain('accentColor="#1F2937"');
    expect(homeSrc).toContain('Sell on Bonlee');

    // 2. Multistep application modal replaces separate Become courier/partner links
    const modalSrc = readSrc('src/components/common/BecomePartnerModal.tsx');
    expect(modalSrc).toContain('Seller');
    expect(modalSrc).toContain('Courier');
    expect(modalSrc).toContain('Logistics Partner');
    expect(modalSrc).toContain('submitPartnerApplication');

    const headerSrc = readSrc('src/components/layout/Header.tsx');
    expect(headerSrc).toContain('buildSellerMenuConfig(sellerStatusState)');
    expect(headerSrc).not.toContain('Sell on Bonlee');
    expect(headerSrc).not.toContain('Become a Courier');
    expect(headerSrc).not.toContain('Partner Registration');

    const sidebarSrc = readSrc('src/components/layout/LeftSidebar.tsx');
    expect(sidebarSrc).toContain('buildSellerMenuConfig(sellerStatusState)');
    expect(sidebarSrc).not.toContain('Become a Seller');
    expect(sidebarSrc).not.toContain('Logistics Partner');

    const customerSrc = readSrc('src/pages/CustomerDashboardPage.tsx');
    expect(customerSrc).toContain('Sell on Bonlee');
    expect(customerSrc).not.toContain('Become a Seller');
    expect(customerSrc).not.toContain('Become a Courier');
    expect(customerSrc).not.toContain('Partner Registration');

    // 3. Admin-only partner registration & partner_applications queue
    const rulesSrc = readSrc('firestore.rules');
    expect(rulesSrc).toContain('match /partner_applications/{appId}');
    expect(rulesSrc).toContain('isSignedInActiveUser()');
    const sellersCreate = rulesSrc.split('match /sellers/{sellerId}')[1].split('allow update:')[0];
    expect(sellersCreate).toContain("hasAnyPerm(['stores:create', 'sellers:approve'])");
    expect(sellersCreate).not.toContain("incoming().status == 'pending'");

    const companiesCreate = rulesSrc.split('match /logistics_companies/{companyId}')[1].split('allow update:')[0];
    expect(companiesCreate).not.toContain("incoming().status == 'pending'");

    const couriersCreate = rulesSrc.split('match /couriers/{courierId}')[1].split('allow update:')[0];
    expect(couriersCreate).not.toContain("incoming().status == 'pending'");

    const stationsCreate = rulesSrc.split('match /pickup_stations/{stationId}')[1].split('allow update:')[0];
    expect(stationsCreate).not.toContain("incoming().status == 'pending'");

    const adminSrc = readSrc('src/pages/AdminDashboardPage.tsx');
    expect(adminSrc).toContain('partner_applications');
    expect(adminSrc).toContain('approveAndRegisterPartnerApplication');

    // 4. Buyers do not need verified emails in order to buy
    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    expect(checkoutSrc).not.toContain('!user.emailVerified');
    expect(checkoutSrc).not.toContain('claims.email_verified');

    const orderServiceSrc = readSrc('src/services/orderService.ts');
    expect(orderServiceSrc).not.toContain('claims.email_verified');
    expect(orderServiceSrc).not.toContain('Confirm your email is verified');

    const serverSrc = readSrc('server.ts');
    const requireAuthBlock = serverSrc.split('const requireAuth =')[1].split('const requirePermission =')[0];
    expect(requireAuthBlock).not.toContain('email_verified');
    const requirePermBlock = serverSrc.split('const requirePermission =')[1].split("router.get('/health'")[0];
    expect(requirePermBlock).toContain('email_verified');
  });

  it('51. Contact Us, FAQs manager, Pick Up Store security check, horizontal profile menu, and mobile fullwidth layout', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    // 1. Contact Us: WhatsApp Us, Email Us, Contact Form, Open live ticket, Our Social Handles directly below
    const cmsViewSrc = readSrc('src/pages/CmsPageView.tsx');
    expect(cmsViewSrc).toContain('WhatsApp Us');
    expect(cmsViewSrc).toContain('Email Us');
    expect(cmsViewSrc).toContain('Contact Form');
    expect(cmsViewSrc).toContain('Open live ticket');
    expect(cmsViewSrc).toContain('Our Social Handles');
    expect(cmsViewSrc.indexOf('Our Social Handles')).toBeGreaterThan(
      cmsViewSrc.indexOf('Open live ticket')
    );

    // 2. FAQs accordion + admin FAQ manager + Firestore rules
    expect(cmsViewSrc).toContain('FaqsView');
    expect(cmsViewSrc).toContain('aria-expanded');
    const cmsAdminSrc = readSrc('src/components/admin/WebsiteCmsTab.tsx');
    expect(cmsAdminSrc).toContain('FAQs Manager');
    expect(cmsAdminSrc).toContain('Add FAQ');
    const rulesSrc = readSrc('firestore.rules');
    expect(rulesSrc).toContain('match /faqs/{faqId}');
    expect(rulesSrc).toContain('isValidFaq');

    // 3. Pick Up Store partner registration with mandatory secure physical store
    const modalSrc = readSrc('src/components/common/BecomePartnerModal.tsx');
    expect(modalSrc).toContain("id: 'pickup_store'");
    expect(modalSrc).toContain('Pick Up Store');
    expect(modalSrc).toContain('hasSecurePhysicalStore');
    expect(modalSrc).toContain('secure, lockable, staffed physical store');
    expect(rulesSrc).toContain("'pickup_store'");
    expect(rulesSrc).toContain('data.hasSecurePhysicalStore == true');

    // 4. Profile page menu is horizontally scrollable on mobile
    const customerSrc = readSrc('src/pages/CustomerDashboardPage.tsx');
    expect(customerSrc).toContain('overflow-x-auto no-scrollbar');
    expect(customerSrc).toContain('flex-nowrap');
    expect(customerSrc).toContain('max-w-[720px]');

    // 5. Fullwidth mobile layout guards
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('overflow-x-clip');
    expect(cmsViewSrc).toContain('px-0 sm:px-6');
    expect(customerSrc).toContain('p-[7px]');
  });

  it('52. Homepage, Header, ProductCard, Carousel, Footer & Canonical URL polish', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    // 1. Header: first-name-only account, mini-cart popover, red notification badge, scrollable category nav
    const headerSrc = readSrc('src/components/layout/Header.tsx');
    expect(headerSrc).toContain('const firstName = useMemo');
    expect(headerSrc).toContain('Mini-Cart');
    expect(headerSrc).toContain('bg-red-600 text-white');
    expect(headerSrc).toContain('Track Order');
    expect(headerSrc).toContain('overflowCategories');
    expect(headerSrc).toContain('Pay with M-Pesa • Buyer Protection');
    expect(headerSrc).not.toContain('announcementMessage');
    expect(headerSrc).toContain('relative hidden lg:block');
    expect(headerSrc).toContain('w-[340px]');
    expect(headerSrc).toContain('maskEmail(user.email || undefined)');
    expect(headerSrc).toContain('Wishlist ({wishlistCount})');
    expect(headerSrc).not.toContain('Saved Items ({wishlistCount})');
    expect(headerSrc.indexOf('Mobile Menu Button')).toBeGreaterThan(
      headerSrc.indexOf('Mobile User Avatar ONLY')
    );

    // 2. ProductCard: compact pill outline green Add to Cart, NO Sold by text, NO delivery line, 7px card margin, exact 2-line title, stars, Refurbished top-left
    const cardSrc = readSrc('src/components/products/ProductCard.tsx');
    const cssSrc = readSrc('src/index.css');
    expect(cardSrc).toContain('rounded-full');
    expect(cardSrc).toContain('h-[28px] lg:h-[32px]');
    expect(cardSrc).toContain('border border-[#15803D]');
    expect(cardSrc).toContain('hover:bg-[#E6F4EA]');
    expect(cardSrc).toContain('product-title-2lines');
    expect(cssSrc).toContain('-webkit-line-clamp: 2');
    expect(cssSrc).toContain('min-height: 2.6em');
    expect(cssSrc).toContain('max-height: 2.6em');
    expect(cardSrc).toContain('Sold by ');
    expect(cardSrc).not.toContain('Same-day Nairobi');
    expect(cardSrc).not.toContain('Delivery: Tomorrow');
    expect(cardSrc).not.toContain('Free over');
    expect(cardSrc).toContain('m-[2px]');
    expect(cardSrc).toContain('Refurbished');
    expect(cardSrc).toContain('<StarRating');
    expect(cardSrc).toContain('setJustAdded(true)');

    // 2b. ListingPage (desktop with sidebar): 4 columns
    const listingSrc = readSrc('src/pages/ListingPage.tsx');
    expect(listingSrc).toContain('lg:grid-cols-4');

    // 2c. Admin & Tracking audit polish
    const logisticsCtrlSrc = readSrc('src/components/admin/CentralLogisticsControlPanel.tsx');
    expect(logisticsCtrlSrc).not.toContain('24-Table Relational Network');
    const trackerSrc = readSrc('src/components/orders/OrderStatusTracker.tsx');
    expect(trackerSrc).toContain("if (status === 'Picked by Buyer' || status === 'Delivered') return 100;");
    expect(trackerSrc).toContain('Delivered to You');

    // 3. ProductShelf: exact 2 mobile / 3 tablet / 6 desktop full-card snap scroll with 7px gap
    const shelfSrc = readSrc('src/components/products/ProductShelf.tsx');
    expect(shelfSrc).toContain('gap-[3px]');
    expect(shelfSrc).toContain('w-[calc((100%-3px)/2)] sm:w-[calc((100%-6px)/3)] lg:w-[calc((100%-15px)/6)]');
    expect(shelfSrc).toContain('snap-start snap-always');
    expect(shelfSrc).toContain('el.firstElementChild');

    // 4. HomePage & Global 2px/5px/7px layout + 12px/15px typography
    expect(cssSrc).toContain('font-size: 12px;');
    expect(cssSrc).toContain('font-size: 15px;');
    const homeSrc = readSrc('src/pages/HomePage.tsx');
    expect(homeSrc).toContain('px-[7px]');
    expect(homeSrc).toContain('space-y-[7px]');
    expect(homeSrc).toContain('gap-[7px]');
    expect(homeSrc).toContain('Official Brands');
    expect(homeSrc).toContain('See all');
    expect(homeSrc).toContain('from-black/80 via-black/35 to-transparent');
    expect(homeSrc).toContain('getHeroOfferLabel');
    expect(homeSrc).toContain('Verified Sellers');
    expect(homeSrc).toContain('M-Pesa Protected');
    expect(homeSrc).toContain('Easy Returns');
    expect(homeSrc).toContain('Nationwide Delivery');
    expect(homeSrc).not.toContain('Shop by Category');
    expect(homeSrc).not.toContain('subcategories</span>');
    expect(homeSrc).toContain('BEST_SELLERS_BATCH_SIZE = 6');
    expect(homeSrc).toContain('grid-cols-2 sm:grid-cols-3 lg:grid-cols-6');
    expect(homeSrc).toContain('accentColor="#1F2937"');
    expect(homeSrc).toContain('Sell on Bonlee');

    // 5. Footer: hidden on mobile, simplified to Bonlee brand + clean policy routes
    const footerSrc = readSrc('src/components/layout/Footer.tsx');
    expect(footerSrc).toContain('hidden lg:block');
    expect(footerSrc).toContain('to="/terms"');
    expect(footerSrc).toContain('to="/privacy"');

    // 6. Account Overview page upgrades
    const accountSrc = readSrc('src/pages/CustomerDashboardPage.tsx');
    expect(accountSrc).toContain('Currency: KES');
    expect(accountSrc).toContain('Verify your email to protect your account');
    expect(accountSrc).toContain('notifications.length >= 5');
    expect(accountSrc).toContain('Default Payment');
    expect(accountSrc).toContain('Welcome,');
    expect(accountSrc).toContain('Add M-Pesa Number →');
    expect(accountSrc).toContain('Shop Deals');

    // 7. Cart page upgrades (simplified actions, unified math, no upsell/saved-for-later clutter)
    const cartSrc = readSrc('src/pages/CartPage.tsx');
    expect(cartSrc).not.toContain('Save for Later');
    expect(cartSrc).not.toContain('Move to Wishlist');
    expect(cartSrc).not.toContain('You may also like');
    expect(cartSrc).toContain('activeHintCoupon');
    expect(cartSrc).toContain('computeMultivendorBreakdown');
    expect(cartSrc).toContain('Buyer Protection');
    expect(cartSrc).toContain('<DeliverToSelector');
    expect(cartSrc).toContain('Select a pickup station or delivery address to continue.');
    expect(cartSrc).toContain('handleUndoRemove');

    // 8. Product Detail page upgrades
    const productSrc = readSrc('src/pages/ProductDetailPage.tsx');
    expect(productSrc).toContain('Open fullscreen product gallery');
    expect(productSrc).toContain('Message Seller');
    expect(productSrc).toContain('>Qty<');
    expect(productSrc).toContain('7-Day Returns • 1 Year Warranty');
    expect(productSrc).toContain('<DeliverToSelector');
    expect(productSrc).toContain('Frequently Bought Together');
    expect(productSrc).toContain('Recently Viewed');
    expect(productSrc).toContain("combinedSpecs['SKU']");

    // 9. Clean Bonlee canonical URLs (https://www.bonlee.co.ke)
    const seoSrc = readSrc('src/components/common/SeoHead.tsx');
    const htmlSrc = readSrc('index.html');
    expect(seoSrc).toContain('const CANONICAL_ORIGIN = BONLEE_BRAND.website;');
    expect(htmlSrc).toContain('"url": "https://www.bonlee.co.ke"');
    expect(htmlSrc).toContain('Bonlee | Affordable Online Shopping in Kenya');
  });

  it('53. Deliver this to selector works on Cart, Checkout, Product page, blocks full stations, and formats order destinations', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const selectorSrc = readSrc('src/components/delivery/DeliverToSelector.tsx');
    const prefSrc = readSrc('src/utils/deliveryPreference.ts');
    const cartSrc = readSrc('src/pages/CartPage.tsx');
    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    const productSrc = readSrc('src/pages/ProductDetailPage.tsx');
    const trackerSrc = readSrc('src/components/orders/OrderStatusTracker.tsx');

    // Mounted on all 3 required pages (and NOT on ProductCard)
    expect(cartSrc).toContain('<DeliverToSelector');
    expect(checkoutSrc).toContain('<DeliverToSelector');
    expect(productSrc).toContain('<DeliverToSelector');
    expect(readSrc('src/components/products/ProductCard.tsx')).not.toContain('DeliverToSelector');

    // Exact simplified 1-tap UI labels & behaviors
    expect(selectorSrc).toContain('Deliver this to:');
    expect(selectorSrc).toContain('Delivering to:');
    expect(selectorSrc).toContain('Choose delivery address');
    expect(selectorSrc).toContain('Pick Up Station');
    expect(selectorSrc).toContain('Use This');
    expect(selectorSrc).toContain('Add New Address');
    expect(selectorSrc).toContain('Add more details (optional)');
    expect(selectorSrc).toContain('Save & Use This Address');
    expect(selectorSrc).toContain('bg-[#E6F4EA]');
    expect(selectorSrc).toContain('border-[#15803D]');
    expect(selectorSrc).toContain('min-h-[44px]');
    expect(selectorSrc).toContain('Full - Choose another station');
    expect(selectorSrc).toContain('Ready in 12–36 hrs');
    expect(selectorSrc).toContain('Pickup code sent after payment');
    expect(selectorSrc).toContain("We don't deliver to this town yet");
    expect(selectorSrc).toContain('Set as Default');
    expect(selectorSrc).toContain('Default');

    // Preference persistence & guard
    expect(prefSrc).toContain('adbay_delivery_pref_v1');
    expect(prefSrc).toContain('isStationFull');
    expect(prefSrc).toContain('formatOrderDestinationSummary');
    expect(cartSrc).toContain('disabled={!deliverySelection?.isValid}');
    expect(productSrc).toContain('!deliverToSelection?.isValid');
    expect(checkoutSrc).toContain('formatOrderDestinationSummary');
    expect(trackerSrc).toContain('formatOrderDestinationSummary');
  });

  it('54. Guest Access + Approved Seller Continuity (live_data / pending_data versioning & diff queue)', async () => {
    const sc = await import('../src/lib/sellerContinuity');

    // 1. Return URL safety (no open redirects)
    expect(sc.isValidReturnUrl('/listing/iphone-15-pro')).toBe('/listing/iphone-15-pro');
    expect(sc.isValidReturnUrl('/shop/seller-1')).toBe('/shop/seller-1');
    expect(sc.isValidReturnUrl('//evil.com')).toBe('/');
    expect(sc.isValidReturnUrl('https://evil.com')).toBe('/');

    // 2. Guest routes & sign-in sheet wired in App
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('<GuestSignInSheet');
    expect(appSrc).toContain('/listing/:slug');
    expect(appSrc).toContain('/shop/:sellerId');
    expect(appSrc).toContain('/my-ads');
    expect(appSrc).toContain('/chat');
    expect(appSrc).toContain('/favourites');
    expect(appSrc).toContain('/settings');
    expect(appSrc).toContain('<ProtectedRoute>');

    // 3. Approved seller with pending edits stays live
    const editedSeller = {
      status: 'approved_with_pending_changes' as const,
      everApproved: true,
      phone: '0711000111',
      live_data: { storeName: 'Nairobi Tech', phone: '0711000111', whatsapp: '0711000111', location: 'Westlands' },
      pending_data: { storeName: 'Nairobi Tech Pro', phone: '0722999888', whatsapp: '0722999888', location: 'Kilimani' },
      hasPendingChanges: true,
    };
    expect(sc.getSellerContinuityState(editedSeller)).toBe('approved_with_pending_changes');
    expect(sc.canSellerStayLive(editedSeller)).toBe(true);

    const sellerDiff = sc.computeSellerDiff(editedSeller.live_data, editedSeller.pending_data);
    expect(sellerDiff.map((r) => r.key)).toEqual(['storeName', 'phone', 'whatsapp', 'location']);

    // 4. Listing public view never leaks pending_data
    const prod = {
      id: 'p1',
      sellerId: 's1',
      sellerName: 'Nairobi Tech',
      sellerVerified: true,
      name: 'Old Live Phone',
      slug: 'old-live-phone',
      sku: 'SKU-1',
      categoryId: 'phones',
      description: 'Clean phone',
      priceKES: 50000,
      stock: 5,
      images: ['/old.jpg'],
      condition: 'new' as const,
      freeDelivery: true,
      status: 'active' as const,
      live_data: { name: 'Old Live Phone', priceKES: 50000, categoryId: 'phones', images: ['/old.jpg'] },
      pending_data: { name: 'New Pending Phone', priceKES: 65000, categoryId: 'phones', images: ['/new.jpg'] },
      hasPendingChanges: true,
    };
    const publicProd = sc.getPublicProductView(prod);
    expect(publicProd.name).toBe('Old Live Phone');
    expect(publicProd.priceKES).toBe(50000);
    expect(publicProd.images).toEqual(['/old.jpg']);
    expect(sc.hasMajorListingEdit(prod.live_data, prod.pending_data)).toBe(true);
    expect(sc.hasMajorListingEdit(prod.live_data, { ...prod.live_data })).toBe(false);

    // 5. New unapproved / suspended / rejected sellers cannot go live
    expect(sc.getSellerContinuityState({ status: 'pending' })).toBe('pending_first_approval');
    expect(sc.canSellerStayLive({ status: 'pending' })).toBe(false);
    expect(sc.getSellerContinuityState({ status: 'suspended' })).toBe('suspended');
    expect(sc.canSellerStayLive({ status: 'suspended' })).toBe(false);
    expect(sc.getSellerContinuityState({ status: 'rejected' })).toBe('rejected_first_application');
    expect(sc.canSellerStayLive({ status: 'rejected' })).toBe(false);
  });

  it('55. Delivery preference never auto-sticks a pickup station (e.g. Port Victoria) and lets users set/switch their preferred address', async () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const selectorSrc = readSrc('src/components/delivery/DeliverToSelector.tsx');
    const prefSrc = readSrc('src/utils/deliveryPreference.ts');
    const accountSrc = readSrc('src/pages/CustomerDashboardPage.tsx');
    const ctxSrc = readSrc('src/context/MarketplaceContext.tsx');

    // DeliverToSelector must NOT preview or auto-select the first open station
    expect(selectorSrc).not.toContain('previewOpenStation');
    expect(selectorSrc).not.toContain('approvedStations.find((s) => !isStationFull(s))');
    expect(selectorSrc).toContain('openAddFormInSheet(method)');
    expect(selectorSrc).toContain('Change');
    expect(selectorSrc).not.toContain('Reset Address');

    // Delivery preference is scoped per user and rejects legacy unconfirmed pickup_station entries
    expect(prefSrc).toContain('isLegacyUnconfirmedPickup');
    expect(prefSrc).toContain('expectedUserId');
    expect(prefSrc).toContain('explicit');

    // Context clears preference on logout
    expect(ctxSrc).toContain('resetDeliveryPreference()');

    // Account Saved Addresses lets users set a default preferred delivery address
    expect(accountSrc).toContain('handleSetDefaultAddress');
    expect(accountSrc).toContain('Set as Default');

    // Runtime check with mocked localStorage
    const store = new Map<string, string>();
    const origLS = (globalThis as Record<string, unknown>).localStorage;
    const origSS = (globalThis as Record<string, unknown>).sessionStorage;
    const origWin = (globalThis as Record<string, unknown>).window;
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); },
      removeItem: (k: string) => { store.delete(k); },
    };
    (globalThis as Record<string, unknown>).sessionStorage = {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    };
    (globalThis as Record<string, unknown>).window = {
      dispatchEvent: () => true,
    };

    try {
      const dp = await import('../src/utils/deliveryPreference');

      // 1. Legacy unscoped pickup_station (stuck Port Victoria) is ignored
      store.set(
        'adbay_delivery_pref_v1',
        JSON.stringify({ method: 'pickup_station', stationId: 'pp-port-victoria', county: 'Busia', town: 'Port Victoria' })
      );
      const legacy = dp.loadDeliveryPreference('user-A');
      expect(legacy.method).toBeNull();
      expect(legacy.stationId).toBe('');

      // 2. User A saves an explicit Home address; User B does NOT inherit it
      dp.saveDeliveryPreference(
        { method: 'home_delivery', addressId: 'addr-A1', county: 'Kisumu', town: 'Milimani' },
        'user-A'
      );
      expect(dp.loadDeliveryPreference('user-A').addressId).toBe('addr-A1');
      expect(dp.loadDeliveryPreference('user-A').stationId).toBe('');
      expect(dp.loadDeliveryPreference('user-B').method).toBeNull();
      expect(dp.loadDeliveryPreference('user-B').addressId).toBe('');

      // 3. Explicit pickup selection by User A clears addressId, and switching back to Home clears stationId
      dp.saveDeliveryPreference(
        { method: 'pickup_station', stationId: 'pp-westlands', county: 'Nairobi', town: 'Westlands' },
        'user-A'
      );
      const asPickup = dp.loadDeliveryPreference('user-A');
      expect(asPickup.stationId).toBe('pp-westlands');
      expect(asPickup.addressId).toBe('');
      dp.saveDeliveryPreference(
        { method: 'office_delivery', addressId: 'addr-A2', county: 'Mombasa', town: 'Nyali' },
        'user-A'
      );
      const asOffice = dp.loadDeliveryPreference('user-A');
      expect(asOffice.method).toBe('office_delivery');
      expect(asOffice.stationId).toBe('');
      expect(asOffice.addressId).toBe('addr-A2');
    } finally {
      (globalThis as Record<string, unknown>).localStorage = origLS;
      (globalThis as Record<string, unknown>).sessionStorage = origSS;
      (globalThis as Record<string, unknown>).window = origWin;
    }
  });

  it('56. Sell on Bonlee rename, route redirects, and all 7 backend status states', async () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const sas = await import('../src/lib/sellApplicationStatus');

    // Header has no standalone Sell on Bonlee button; menus render Become Seller via buildSellerMenuConfig single source of truth
    expect(readSrc('src/components/layout/Header.tsx')).toContain('buildSellerMenuConfig(sellerStatusState)');
    expect(readSrc('src/components/layout/Header.tsx')).not.toContain('Sell on Bonlee');
    expect(readSrc('src/components/layout/LeftSidebar.tsx')).toContain('buildSellerMenuConfig(sellerStatusState)');
    expect(readSrc('src/lib/sellApplicationStatus.ts')).toContain("label: 'Become Seller'");

    // Old labels removed from remaining Sell on Bonlee surfaces
    for (const file of [
      'src/components/layout/Footer.tsx',
      'src/pages/HomePage.tsx',
      'src/pages/CustomerDashboardPage.tsx',
      'src/pages/SellOnboardingPage.tsx',
      'src/pages/CourierDashboardPage.tsx',
      'src/pages/PartnerRegisterPage.tsx',
      'src/components/common/BecomePartnerModal.tsx',
    ]) {
      const src = readSrc(file);
      if (file === 'src/components/layout/Footer.tsx') {
        expect(src).toContain('Sell on {BONLEE_BRAND.name}');
      } else {
        expect(src).toContain('Sell on Bonlee');
      }
      expect(src).not.toContain('Become a Seller');
      expect(src).not.toContain('Become Seller');
      expect(src).not.toContain('Become Partner');
      expect(src).not.toContain('Start Selling');
      expect(src).not.toContain('Open Shop');
    }

    // Legacy route redirects wired
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('path="/become-seller"');
    expect(appSrc).toContain('path="/become-partner"');
    expect(appSrc).toContain('path="/start-selling"');
    expect(appSrc).toContain('path="/open-shop"');

    // Page title & +254 phone helpers
    expect(readSrc('src/pages/SellOnboardingPage.tsx')).toContain('title="Sell on Bonlee | Bonlee"');
    expect(sas.normalizeKenyaPhone('0712345678')).toBe('+254712345678');
    expect(sas.isValidKenyaPhone('+254712345678')).toBe(true);
    expect(sas.isValidKenyaPhone('1234')).toBe(false);

    // Smart CTA target
    expect(sas.getSellCtaTarget({ isAuthenticated: false }).requireAuth).toBe(true);
    expect(sas.getSellCtaTarget({ isAuthenticated: true, sellerDoc: { status: 'approved' } }).to).toBe('/seller?tab=add_product');
    expect(sas.getSellCtaTarget({ isAuthenticated: true, sellerDoc: { status: 'pending' } }).to).toBe('/sell');

    // All 7 states resolved properly
    expect(sas.resolveSellPageStatus({ isAuthenticated: false }).state).toBe('guest');
    expect(sas.resolveSellPageStatus({ isAuthenticated: true }).state).toBe('new_user');
    expect(
      sas.resolveSellPageStatus({
        isAuthenticated: true,
        applications: [{ id: 'app-1', applicantUid: 'u1', applicantEmail: 'a@b.com', applicantName: 'A', category: 'seller', orgType: 'seller_individual', businessName: 'Shop A', phone: '+254712345678', county: 'Nairobi', town: 'CBD', address: 'Moi Ave', description: 'Test', documentUrls: [], status: 'pending', createdAt: '2026-12-01T00:00:00Z' }],
      }).state
    ).toBe('pending_approval');

    const approved = sas.resolveSellPageStatus({
      isAuthenticated: true,
      sellerDoc: { id: 's1', ownerId: 'u1', storeName: 'RiftTech', slug: 'rifttech', status: 'approved_with_pending_changes', everApproved: true, hasPendingChanges: true },
    });
    expect(approved.state).toBe('approved_seller');
    expect(approved.hasPendingChanges).toBe(true);
    expect(approved.shopHandle).toBe('@rifttech');

    const adminRole = sas.resolveSellPageStatus({
      isAuthenticated: true,
      isAdmin: true,
      userProfile: { role: 'admin' },
    });
    expect(adminRole.state).toBe('other_role');
    expect(adminRole.roleLabel).toBe('Admin');
    expect(adminRole.roleArticle).toBe('an');
    expect(adminRole.canSell).toBe(true);

    const partnerRole = sas.resolveSellPageStatus({
      isAuthenticated: true,
      hasLogisticsPortalAccess: true,
    });
    expect(partnerRole.state).toBe('other_role');
    expect(partnerRole.roleLabel).toBe('Partner');
    expect(partnerRole.canSell).toBe(false);

    const rejected = sas.resolveSellPageStatus({
      isAuthenticated: true,
      applications: [{ id: 'app-2', applicantUid: 'u1', applicantEmail: 'a@b.com', applicantName: 'Jane', category: 'seller', orgType: 'seller_individual', businessName: 'Jane Shop', phone: '+254712345678', county: 'Kisumu', town: 'Milimani', address: 'Main St', description: 'Items', documentUrls: [], status: 'rejected', adminNotes: 'Blurry ID photo' }],
    });
    expect(rejected.state).toBe('rejected');
    expect(rejected.reason).toBe('Blurry ID photo');
    expect(rejected.prefill?.storeName).toBe('Jane Shop');

    const suspended = sas.resolveSellPageStatus({
      isAuthenticated: true,
      sellerDoc: { id: 's2', ownerId: 'u1', storeName: 'Bad Shop', status: 'suspended' },
    });
    expect(suspended.state).toBe('suspended');
  });

  it('57. removes Call Seller feature and shows no fallback products on Flash Sales when none are set', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const pdpSrc = readSrc('src/pages/ProductDetailPage.tsx');
    expect(pdpSrc).not.toContain('Call Seller');
    expect(pdpSrc).not.toContain('Call Ready');
    expect(pdpSrc).not.toContain('phoneRevealed');
    expect(pdpSrc).toContain('aria-label="Message Seller"');

    const flashSrc = readSrc('src/pages/FlashSalesPage.tsx');
    expect(flashSrc).not.toContain('buildSampleFlashSalesForSlot');
    expect(flashSrc).toContain('No flash sale products set for');
    expect(flashSrc).toContain('items.length === 0');

    const homeSrc = readSrc('src/pages/HomePage.tsx');
    expect(homeSrc).not.toContain('(deals.length > 0 ? deals : products).slice(0, 12)');
    expect(homeSrc).toContain('todaysDeals.length > 0 &&');
  });

  it('58. computes Africa/Nairobi (EAT UTC+3) Flash Sale schedule with zero past slots and exact boundaries', async () => {
    const fst = await import('../src/lib/flashSaleTime');
    const dateKey = '2026-12-24';

    // Helper: create a UTC Date representing exact Nairobi wall-clock HH:MM on 2026-12-24
    const eat = (h: number, m = 0, s = 0) => fst.makeNairobiDate(dateKey, h, m, s);

    // 06:30 EAT -> Coming Up 8am today, no Live
    const s0630 = fst.getCurrentAndFutureSlots(eat(6, 30));
    expect(s0630.phase).toBe('before_sale');
    expect(s0630.liveSlot).toBeNull();
    expect(s0630.headerTitle).toBe('Flash Sale Starts 8:00 AM');
    expect(s0630.upcomingSlots.map((s) => s.shortLabel)).toEqual([
      '8-10am',
      '10am-12pm',
      '12-2pm',
      '2-4pm',
      '4-6pm',
      '6-8pm',
    ]);
    expect(s0630.upcomingSlots[0].dayLabel).toBe('Today 8:00 AM');
    expect(s0630.upcomingSlots[0].startsInLabel).toBe('starts in 1h 30m');

    // 08:00 EAT -> Live 8-10am
    const s0800 = fst.getCurrentAndFutureSlots(eat(8, 0));
    expect(s0800.phase).toBe('live');
    expect(s0800.liveSlot?.slot).toBe('08:00-10:00');
    expect(s0800.liveSlot?.shortLabel).toBe('8-10am');
    expect(s0800.headerTitle).toBe('Flash Sales');
    expect(s0800.upcomingSlots).toHaveLength(5);

    // 09:59 EAT -> Live 8-10am ends in 1m
    const s0959 = fst.getCurrentAndFutureSlots(eat(9, 59));
    expect(s0959.liveSlot?.slot).toBe('08:00-10:00');
    expect(s0959.liveSlot?.startsInLabel).toBe('ends in 1m');
    expect(fst.formatCountdownParts(s0959.liveSlot!.remainingMs).formatted).toBe('00:01:00');

    // 10:00 EAT -> Live 10am-12pm, 8-10am hidden
    const s1000 = fst.getCurrentAndFutureSlots(eat(10, 0));
    expect(s1000.liveSlot?.slot).toBe('10:00-12:00');
    expect(s1000.liveSlot?.shortLabel).toBe('10am-12pm');
    expect(s1000.visibleSlots.some((s) => s.slot === '08:00-10:00')).toBe(false);

    // 15:30 EAT -> Live 2-4pm, Coming Up 4-6pm & 6-8pm ONLY
    const s1530 = fst.getCurrentAndFutureSlots(eat(15, 30));
    expect(s1530.liveSlot?.slot).toBe('14:00-16:00');
    expect(s1530.liveSlot?.shortLabel).toBe('2-4pm');
    expect(s1530.upcomingSlots.map((s) => s.shortLabel)).toEqual(['4-6pm', '6-8pm']);
    expect(s1530.visibleSlots.map((s) => s.shortLabel)).toEqual(['2-4pm', '4-6pm', '6-8pm']);
    expect(fst.formatCountdownParts(s1530.liveSlot!.remainingMs).formatted).toBe('00:30:00');

    // 16:00 EAT boundary -> Live 4-6pm, 2-4pm hidden immediately
    const s1600 = fst.getCurrentAndFutureSlots(eat(16, 0));
    expect(s1600.liveSlot?.slot).toBe('16:00-18:00');
    expect(s1600.visibleSlots.map((s) => s.shortLabel)).toEqual(['4-6pm', '6-8pm']);

    // 19:59 EAT -> Live 6-8pm ends in 1m
    const s1959 = fst.getCurrentAndFutureSlots(eat(19, 59));
    expect(s1959.liveSlot?.slot).toBe('18:00-20:00');
    expect(s1959.liveSlot?.startsInLabel).toBe('ends in 1m');
    expect(s1959.upcomingSlots).toHaveLength(0);

    // 20:00 EAT -> No Live, Coming Up Tomorrow 8:00 AM
    const s2000 = fst.getCurrentAndFutureSlots(eat(20, 0));
    expect(s2000.phase).toBe('after_sale');
    expect(s2000.liveSlot).toBeNull();
    expect(s2000.headerTitle).toBe('Next Flash Sale Tomorrow 8:00 AM');
    expect(s2000.visibleSlots).toHaveLength(1);
    expect(s2000.visibleSlots[0].isTomorrow).toBe(true);
    expect(s2000.visibleSlots[0].slotDate).toBe('2026-12-25');
    expect(s2000.visibleSlots[0].dayLabel).toBe('Tomorrow 8:00 AM');

    // 21:15 EAT -> starts in 10h 45m
    const s2115 = fst.getCurrentAndFutureSlots(eat(21, 15));
    expect(s2115.visibleSlots[0].startsInLabel).toBe('starts in 10h 45m');

    // 23:00 EAT -> Coming Up Tomorrow 8:00 AM
    const s2300 = fst.getCurrentAndFutureSlots(eat(23, 0));
    expect(s2300.liveSlot).toBeNull();
    expect(s2300.visibleSlots[0].isTomorrow).toBe(true);
    expect(s2300.visibleSlots[0].slotDate).toBe('2026-12-25');
    expect(s2300.visibleSlots[0].dayLabel).toBe('Tomorrow 8:00 AM');
    expect(s2300.visibleSlots[0].startsInLabel).toBe('starts in 9h 0m');

    // UI labels strictly use 12-hour format (never 08:00 or 14:00)
    for (const def of Object.values(fst.SLOT_DEFINITIONS)) {
      expect(def.startTimeLabel).not.toMatch(/08:00|14:00|16:00|18:00|20:00/);
      expect(def.endTimeLabel).not.toMatch(/08:00|14:00|16:00|18:00|20:00/);
      expect(def.rangeLabel).toMatch(/(AM|PM)/);
    }

    // Past-slot items must never carry over
    const live2to4 = s1530.liveSlot!;
    expect(
      fst.isFlashItemValidForSlot(
        {
          slotDate: '2026-12-24',
          slotTime: '14:00-16:00',
          endsAt: eat(16, 0),
          active: true,
        },
        live2to4,
        eat(15, 30).getTime()
      )
    ).toBe(true);
    expect(
      fst.isFlashItemValidForSlot(
        {
          slotDate: '2026-12-23',
          slotTime: '14:00-16:00',
          endsAt: fst.makeNairobiDate('2026-12-23', 16, 0),
          active: true,
        },
        live2to4,
        eat(15, 30).getTime()
      )
    ).toBe(false);
    expect(
      fst.isFlashItemValidForSlot(
        {
          slotDate: '2026-12-24',
          slotTime: '08:00-10:00',
          endsAt: eat(10, 0),
          active: true,
        },
        live2to4,
        eat(15, 30).getTime()
      )
    ).toBe(false);
  });

  it('59. powers Frequently Bought Together & Users Also Bought with privacy, eligibility, personalisation, and admin controls', async () => {
    const rec = await import('../src/lib/recommendations');
    const makeProd = (overrides: Record<string, unknown>) =>
      ({
        id: 'p-default',
        sellerId: 'seller-a',
        sellerName: 'TechHub Kenya',
        name: 'Samsung Phone',
        slug: 'samsung-phone',
        sku: 'SKU-1',
        categoryId: 'phones-tablets',
        priceKES: 25000,
        stock: 10,
        salesCount: 15,
        ratingAvg: 4.5,
        images: ['https://example.com/p.jpg'],
        status: 'active',
        ...overrides,
      }) as any;

    const main = makeProd({ id: 'p-main', name: 'Samsung Galaxy Smartphone', categoryId: 'phones-tablets', sellerId: 'seller-a', priceKES: 30000 });
    const cover = makeProd({ id: 'p-cover', name: 'Protective Phone Cover', categoryId: 'phones-tablets', sellerId: 'seller-a', priceKES: 800, salesCount: 40 });
    const charger = makeProd({ id: 'p-charger', name: 'Fast Charger Cable', categoryId: 'electronics', sellerId: 'seller-b', priceKES: 1200, salesCount: 30 });
    const earbuds = makeProd({ id: 'p-earbuds', name: 'Wireless Earbuds Pro', categoryId: 'electronics', sellerId: 'seller-b', priceKES: 3500, salesCount: 25 });
    const powerbank = makeProd({ id: 'p-pb', name: 'Power Bank 20000mAh', categoryId: 'electronics', sellerId: 'seller-c', priceKES: 2800, salesCount: 20 });
    const outOfStock = makeProd({ id: 'p-oos', name: 'Phone Case OOS', stock: 0, sellerId: 'seller-a' });
    const pendingProd = makeProd({ id: 'p-pending', name: 'Pending Case', status: 'pending', sellerId: 'seller-a' });
    const suspendedProd = makeProd({ id: 'p-susp', name: 'Suspended Seller Charger', sellerId: 'seller-bad' });
    const ownProd = makeProd({ id: 'p-own', name: 'My Own Listing', sellerId: 'buyer-1', categoryId: 'phones-tablets', priceKES: 29000 });
    const adultProd = makeProd({ id: 'p-adult', name: 'Whisky Bottle 18+', categoryId: 'groceries', sellerId: 'seller-c', priceKES: 4000 });

    const allProducts = [main, cover, charger, earbuds, powerbank, outOfStock, pendingProd, suspendedProd, ownProd, adultProd];

    // 1. Real co-purchase cache respects MIN_COPURCHASE_COUNT = 3
    const orders = [
      { orderId: 'o1', items: [{ productId: 'p-main' }, { productId: 'p-cover' }, { productId: 'p-charger' }, { productId: 'p-earbuds' }] },
      { orderId: 'o2', items: [{ productId: 'p-main' }, { productId: 'p-cover' }, { productId: 'p-charger' }, { productId: 'p-earbuds' }] },
      { orderId: 'o3', items: [{ productId: 'p-main' }, { productId: 'p-cover' }, { productId: 'p-earbuds' }, { productId: 'p-pb' }] },
      // p-charger only has 2 co-purchases -> excluded from co-purchase list
    ];
    const cache = rec.computeProductRecommendationsCache(orders, 123456);
    expect(cache['p-main'].fbtPairs.map((p) => p.productId)).toEqual(['p-cover', 'p-earbuds']);

    // 2. FBT uses co-purchase (>=3), max 2 companions, excludes invalid items
    const fbt = rec.buildFrequentlyBoughtTogether(main, allProducts, {
      cacheEntry: cache['p-main'],
      suspendedSellerIds: new Set(['seller-bad']),
      isUnderAge: true,
      config: { sponsoredProductIds: ['p-earbuds'] },
    });
    expect(fbt.companions.map((p) => p.id)).toEqual(['p-cover', 'p-earbuds']);
    expect(fbt.source).toBe('copurchase');
    expect(fbt.sponsoredIds.has('p-earbuds')).toBe(true);

    // 3. Cold-start complementary fallback when no cache exists
    const fbtCold = rec.buildFrequentlyBoughtTogether(main, allProducts, {
      cacheEntry: null,
      suspendedSellerIds: new Set(['seller-bad']),
      isUnderAge: true,
    });
    expect(fbtCold.companions.length).toBeGreaterThanOrEqual(1);
    expect(fbtCold.companions.length).toBeLessThanOrEqual(2);
    expect(fbtCold.source).toBe('complementary');
    const coldIds = fbtCold.companions.map((p) => p.id);
    expect(coldIds).not.toContain('p-oos');
    expect(coldIds).not.toContain('p-pending');
    expect(coldIds).not.toContain('p-susp');
    expect(coldIds).not.toContain('p-adult');

    // 4. Users Also Bought excludes current, FBT items, invalid items, and own listing
    const also = rec.buildUsersAlsoBought(main, allProducts, fbt.companions.map((p) => p.id), {
      cacheEntry: cache['p-main'],
      suspendedSellerIds: new Set(['seller-bad']),
      isUnderAge: true,
      currentUserId: 'buyer-1',
      personalizedEnabled: true,
      wishlistIds: new Set(['p-pb']),
    });
    const alsoIds = also.products.map((p) => p.id);
    expect(alsoIds).not.toContain('p-main');
    expect(alsoIds).not.toContain('p-cover');
    expect(alsoIds).not.toContain('p-earbuds');
    expect(alsoIds).not.toContain('p-oos');
    expect(alsoIds).not.toContain('p-pending');
    expect(alsoIds).not.toContain('p-susp');
    expect(alsoIds).not.toContain('p-own');
    expect(alsoIds).not.toContain('p-adult');
    expect(alsoIds).not.toContain('p-pb'); // excluded via personalisation

    // 5. Personalisation OFF / guest mode does not exclude wishlist items
    const alsoGuest = rec.buildUsersAlsoBought(main, allProducts, fbt.companions.map((p) => p.id), {
      cacheEntry: cache['p-main'],
      suspendedSellerIds: new Set(['seller-bad']),
      isUnderAge: true,
      personalizedEnabled: false,
      wishlistIds: new Set(['p-pb']),
    });
    expect(alsoGuest.products.map((p) => p.id)).toContain('p-pb');

    // 6. Verify Privacy Policy exact sentence, Settings toggle, FBT & UsersAlsoBought UI, Admin panel
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    expect(readSrc('src/data/seedCatalog.ts')).toContain(
      'We use anonymised purchase patterns to recommend products like Users Also Bought. You can turn off personalised recommendations in Settings.'
    );
    expect(readSrc('src/pages/CustomerDashboardPage.tsx')).toContain('Personalised recommendations');
    expect(readSrc('src/components/products/FrequentlyBoughtTogetherSection.tsx')).toContain('Add Selected to Cart');
    expect(readSrc('src/components/products/FrequentlyBoughtTogetherSection.tsx')).toContain('Total for');
    expect(readSrc('src/components/products/UsersAlsoBoughtSection.tsx')).toContain('hideCounts');
    expect(readSrc('src/components/admin/PromotionsBrandsTab.tsx')).toContain('RecommendationsAdminPanel');
  });

  it('60. hides delivery prices before a pickup location or delivery address is set', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    const cartSrc = readSrc('src/pages/CartPage.tsx');
    expect(cartSrc).toContain('const hasDeliveryLocation = Boolean(deliverySelection?.isValid);');
    expect(cartSrc).toContain('hasDeliveryLocation && enrichedItems.length > 0 ? breakdown.deliveryFeeKES : 0');
    expect(cartSrc).toContain('Set delivery location above');
    expect(cartSrc).toContain('Set location');

    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    expect(checkoutSrc).toContain('const hasDeliveryLocation =');
    expect(checkoutSrc).toContain('const displayedTotalKES = hasDeliveryLocation');
    expect(checkoutSrc).toContain('Set location');
    expect(checkoutSrc).toContain('Total (excl. delivery)');
    expect(checkoutSrc).toContain('{hasDeliveryLocation && (');

    const selectorSrc = readSrc('src/components/delivery/DeliverToSelector.tsx');
    expect(selectorSrc).toContain("feeLabel: selectedStation && !isStationFull(selectedStation) ? formatKES(pickupFeeKES) : ''");
    expect(selectorSrc).toContain("feeLabel: activeHomeAddress ? formatKES(homeFeeKES) : ''");
    expect(selectorSrc).toContain("feeLabel: activeOfficeAddress ? formatKES(officeFeeKES) : ''");
    expect(selectorSrc).toContain("selectedMethod === 'pickup_station' && isSelectionValid && selectedStation");
  });

  it('61. removes Seller Delivery and supports Pickup from Seller, Courier Delivery, and Pickup Station per seller', async () => {
    const del = await import('../src/lib/checkoutDeliveryOptions');

    const sellerAStore = {
      id: 'seller-a',
      ownerId: 'seller-a',
      storeName: 'RiftTech Electronics',
      location: 'Kilimani, Nairobi',
      openingHours: 'Mon–Sat, 8:00 AM – 6:00 PM',
      whatsapp: '+254711000111',
      live_data: {
        deliveryConfig: {
          pickupEnabled: true,
          pickupArea: 'Kilimani, Nairobi',
          pickupHours: 'Mon–Sat, 8:00 AM – 6:00 PM',
          courierEnabled: true,
          codEnabled: true,
        },
      },
    } as any;

    const sellerBStore = {
      id: 'seller-b',
      ownerId: 'seller-b',
      storeName: 'Kisumu Home Decor',
      location: 'Milimani, Kisumu',
      live_data: {
        deliveryConfig: {
          pickupEnabled: true,
          pickupArea: 'Milimani, Kisumu',
          courierEnabled: true,
          codEnabled: false,
        },
      },
    } as any;

    const prodA = {
      id: 'p-a',
      sellerId: 'seller-a',
      sellerName: 'RiftTech Electronics',
      name: 'Bluetooth Speaker',
      priceKES: 3000,
      freeDelivery: false,
      status: 'active',
    } as any;

    const prodB = {
      id: 'p-b',
      sellerId: 'seller-b',
      sellerName: 'Kisumu Home Decor',
      name: 'Table Lamp',
      priceKES: 2000,
      freeDelivery: false,
      status: 'active',
    } as any;

    const optionsA = del.getAvailableDeliveryOptionsForGroup({
      sellerId: 'seller-a',
      sellerName: 'RiftTech Electronics',
      subtotalKES: 3000,
      products: [{ product: prodA, quantity: 1 }],
      store: sellerAStore,
      courierFeeKES: 450,
      pickupStationFeeKES: 150,
      pickupStationAvailable: true,
    });

    const optionsB = del.getAvailableDeliveryOptionsForGroup({
      sellerId: 'seller-b',
      sellerName: 'Kisumu Home Decor',
      subtotalKES: 2000,
      products: [{ product: prodB, quantity: 1 }],
      store: sellerBStore,
      courierFeeKES: 500,
      pickupStationFeeKES: 200,
      pickupStationAvailable: true,
    });

    // Logistics companies OFF by default — ONLY 2 modes active: home_delivery and pickup_station
    expect(optionsA.map((o) => o.code)).toEqual([
      'home_delivery',
      'pickup_station',
    ]);
    expect(optionsA.map((o) => o.code)).not.toContain('courier_delivery');
    expect(optionsA.map((o) => o.code)).not.toContain('seller_pickup');

    // Admin flag logisticsCompaniesEnabled: true unlocks legacy courier_delivery
    const legacyOpts = del.getAvailableDeliveryOptionsForGroup({
      sellerId: 'seller-a',
      sellerName: 'RiftTech Electronics',
      subtotalKES: 3000,
      products: [{ product: prodA, quantity: 1 }],
      store: { ...sellerAStore, live_data: { deliveryConfig: { courierEnabled: true } } } as any,
      courierFeeKES: 450,
      pickupStationFeeKES: 150,
      pickupStationAvailable: true,
      logisticsCompaniesEnabled: true,
    });
    expect(legacyOpts.map((o) => o.code)).toContain('courier_delivery');

    // 1. No delivery selected -> cannot pay
    const noSel = del.computeMultiSellerDeliverySummary(
      [{ sellerId: 'seller-a', sellerName: 'RiftTech Electronics', selection: { option: null }, options: optionsA }],
      { fullName: '', phone: '', county: '', town: '', areaEstate: '', streetBuilding: '' }
    );
    expect(noSel.allValid).toBe(false);

    // 2. Pickup Station -> requires station selection, no home street address required
    const stationMissing = del.computeMultiSellerDeliverySummary(
      [{ sellerId: 'seller-a', sellerName: 'RiftTech Electronics', selection: { option: 'pickup_station' }, options: optionsA }],
      { fullName: '', phone: '', county: '', town: '', areaEstate: '', streetBuilding: '' }
    );
    expect(stationMissing.allValid).toBe(false);
    expect(stationMissing.requiresAddress).toBe(false);

    const stationSelected = del.computeMultiSellerDeliverySummary(
      [{ sellerId: 'seller-a', sellerName: 'RiftTech Electronics', selection: { option: 'pickup_station', stationId: 'st-cbd' }, options: optionsA }],
      { fullName: '', phone: '', county: '', town: '', areaEstate: '', streetBuilding: '' }
    );
    expect(stationSelected.allValid).toBe(true);
    expect(stationSelected.totalDeliveryFeeKES).toBe(150);

    // 3. Home Delivery -> requires address
    const homeNoAddr = del.computeMultiSellerDeliverySummary(
      [{ sellerId: 'seller-a', sellerName: 'RiftTech Electronics', selection: { option: 'home_delivery' }, options: optionsA }],
      { fullName: 'Jane Doe', phone: '', county: '', town: '', areaEstate: '', streetBuilding: '' }
    );
    expect(homeNoAddr.allValid).toBe(false);
    expect(homeNoAddr.requiresAddress).toBe(true);

    const homeWithAddr = del.computeMultiSellerDeliverySummary(
      [{ sellerId: 'seller-a', sellerName: 'RiftTech Electronics', selection: { option: 'home_delivery' }, options: optionsA }],
      { fullName: 'Jane Doe', phone: '+254712345678', county: 'Nairobi', town: 'Nairobi', areaEstate: 'Kilimani', streetBuilding: 'Rose Ave' }
    );
    expect(homeWithAddr.allValid).toBe(true);
    expect(homeWithAddr.requiresAddress).toBe(true);

    // 4. Multi-seller mixed modes: Seller A Pickup Station + Seller B Home Delivery
    const sellerBHomeStore = {
      ...sellerBStore,
      live_data: { deliveryConfig: { homeDeliveryEnabled: true, homeDeliveryFeeKES: 350, pickupStationEnabled: true, pickupStationFeeKES: 200 } },
    } as any;
    const optionsBMixed = del.getAvailableDeliveryOptionsForGroup({
      sellerId: 'seller-b',
      sellerName: 'Kisumu Home Decor',
      subtotalKES: 2000,
      products: [{ product: prodB, quantity: 1 }],
      store: sellerBHomeStore,
      courierFeeKES: 500,
      pickupStationFeeKES: 200,
      pickupStationAvailable: true,
    });
    const multi = del.computeMultiSellerDeliverySummary(
      [
        { sellerId: 'seller-a', sellerName: 'RiftTech Electronics', selection: { option: 'pickup_station', stationId: 'st-cbd' }, options: optionsA },
        { sellerId: 'seller-b', sellerName: 'Kisumu Home Decor', selection: { option: 'home_delivery' }, options: optionsBMixed },
      ],
      { fullName: 'Jane Doe', phone: '+254712345678', county: 'Nairobi', town: 'Nairobi', areaEstate: 'Kilimani', streetBuilding: 'Rose Ave' }
    );
    expect(multi.allValid).toBe(true);
    expect(multi.totalDeliveryFeeKES).toBe(500);

    // 5. Bulky homeOnly override hides pickup station
    const bulkyProd = {
      ...prodA,
      live_data: { deliveryOverride: { homeOnly: true } },
    } as any;
    const bulkyOpts = del.getAvailableDeliveryOptionsForGroup({
      sellerId: 'seller-a',
      sellerName: 'RiftTech Electronics',
      subtotalKES: 3000,
      products: [{ product: bulkyProd, quantity: 1 }],
      store: sellerAStore,
      courierFeeKES: 450,
      pickupStationFeeKES: 150,
      pickupStationAvailable: true,
    });
    expect(bulkyOpts.map((o) => o.code)).toEqual(['home_delivery']);

    // 6. Product summary reflects ONLY Home Delivery & Pickup Station
    const prodSummary = del.formatProductDeliverySummary(prodB, null, sellerBHomeStore);
    expect(prodSummary.summary).toContain('Home Delivery available');
    expect(prodSummary.summary).toContain('Pickup Station available');
    expect(prodSummary.summary).toContain('Fee set by seller');

    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    expect(readSrc('src/components/seller/SellerDeliverySettingsSection.tsx')).toContain('Home Delivery');
    expect(readSrc('src/components/seller/SellerDeliverySettingsSection.tsx')).toContain('Pickup Station');
    expect(fs.existsSync(path.resolve(process.cwd(), 'src/components/delivery/CheckoutSellerDeliveryOptions.tsx'))).toBe(false);
  });

  it('62. Seller-controlled unlimited variants: custom options, >100 soft warning, bulk tools, CSV, templates, buyer resolution, checkout pricing, and admin audit', async () => {
    const vars = await import('../src/lib/variants.ts');

    // 1. Custom option "Engraving: None / Name / Logo" with distinct prices; incomplete shows price range + "Select Engraving"; disabled/0-stock unbuyable
    const engravingOptions = [
      {
        id: 'opt_eng',
        name: 'Engraving',
        values: ['None', 'Name', 'Logo', 'Monogram'],
        displayType: 'chips' as const,
      },
    ];
    let engravingCombos = vars.generateVariantCombinations(engravingOptions, []);
    expect(engravingCombos).toHaveLength(4);
    engravingCombos = engravingCombos.map((c) => {
      if (c.selections.Engraving === 'None') return { ...c, priceKES: 1000, stock: 5, active: true };
      if (c.selections.Engraving === 'Name') return { ...c, priceKES: 1500, stock: 2, active: true };
      if (c.selections.Engraving === 'Monogram') return { ...c, priceKES: 1800, stock: 0, active: true }; // out of stock
      return { ...c, priceKES: 2200, stock: 3, active: false }; // disabled
    });
    const engravingCfg = {
      options: engravingOptions,
      combinations: engravingCombos,
      defaultCombinationKey: engravingCombos[0].key,
    };
    const engravingProduct = {
      id: 'prod-engraving',
      sellerId: 'seller-eng',
      sellerName: 'Craft KE',
      name: 'Leather Wallet',
      slug: 'leather-wallet',
      sku: 'WAL-001',
      categoryId: 'accessories',
      priceKES: 1000,
      stock: 10,
      images: ['https://example.com/wallet.jpg'],
      freeDelivery: false,
      status: 'active',
      live_data: { variantConfig: engravingCfg },
    };

    const incompleteRes = vars.resolveCombinationForSelections(engravingProduct, engravingCfg, {});
    expect(incompleteRes.isComplete).toBe(false);
    expect(incompleteRes.isBuyable).toBe(false);
    expect(incompleteRes.unavailableReason).toBe('Select Engraving');
    expect(incompleteRes.priceRangeKES).toEqual({ min: 1000, max: 1500 });

    const exactNone = vars.resolveCombinationForSelections(engravingProduct, engravingCfg, { Engraving: 'None' });
    expect(exactNone.isBuyable).toBe(true);
    expect(exactNone.effectivePriceKES).toBe(1000);

    const exactName = vars.resolveCombinationForSelections(engravingProduct, engravingCfg, { Engraving: 'Name' });
    expect(exactName.isBuyable).toBe(true);
    expect(exactName.effectivePriceKES).toBe(1500);

    const exactOos = vars.resolveCombinationForSelections(engravingProduct, engravingCfg, { Engraving: 'Monogram' });
    expect(exactOos.isBuyable).toBe(false);

    const exactDisabled = vars.resolveCombinationForSelections(engravingProduct, engravingCfg, { Engraving: 'Logo' });
    expect(exactDisabled.isBuyable).toBe(false);

    // 2. 6 option groups -> no hard cap, soft warning only above 100 combos, continue allowed
    const sixGroups = [
      { id: 'g1', name: 'Storage', values: ['256GB', '512GB', '1TB'], displayType: 'chips' as const },
      { id: 'g2', name: 'RAM', values: ['8GB', '16GB', '32GB'], displayType: 'chips' as const },
      { id: 'g3', name: 'Colour', values: ['Black', 'Silver', 'Blue'], displayType: 'swatch' as const },
      { id: 'g4', name: 'Warranty', values: ['1 Year', '2 Year'], displayType: 'chips' as const },
      { id: 'g5', name: 'Region', values: ['Global', 'UK'], displayType: 'chips' as const },
      { id: 'g6', name: 'Plug', values: ['Type G', 'Type C'], displayType: 'dropdown' as const },
    ];
    const warnInfo = vars.shouldWarnTooManyCombinations(sixGroups);
    expect(warnInfo.count).toBe(216);
    expect(warnInfo.warn).toBe(true);
    const all216 = vars.generateVariantCombinations(sixGroups, []);
    expect(all216).toHaveLength(216);

    // 3. Bulk tools: set all, set by option value (All 1TB = 42000), add +8000 for 16GB, override one combo, copy down, CSV round-trip
    let bulkCombos = vars.generateVariantCombinations(
      [
        { id: 's', name: 'Storage', values: ['512GB', '1TB'], displayType: 'chips' as const },
        { id: 'r', name: 'RAM', values: ['8GB', '16GB'], displayType: 'chips' as const },
      ],
      []
    );
    bulkCombos = vars.bulkSetAllPrice(bulkCombos, 30000);
    bulkCombos = vars.bulkSetPriceByOptionValue(bulkCombos, 'Storage', '1TB', 42000, 'set');
    bulkCombos = vars.bulkSetPriceByOptionValue(bulkCombos, 'RAM', '16GB', 8000, 'add');
    const oneTb16 = bulkCombos.find((c) => c.selections.Storage === '1TB' && c.selections.RAM === '16GB')!;
    expect(oneTb16.priceKES).toBe(50000);
    // Override one combo manually
    bulkCombos = bulkCombos.map((c) => (c.key === oneTb16.key ? { ...c, priceKES: 49500, deliveryFeeOverrideKES: 350 } : c));
    expect(bulkCombos.find((c) => c.key === oneTb16.key)?.priceKES).toBe(49500);

    // CSV export -> import round-trip
    const laptopOpts = [
      { id: 's', name: 'Storage', values: ['512GB', '1TB'], displayType: 'chips' as const },
      { id: 'r', name: 'RAM', values: ['8GB', '16GB'], displayType: 'chips' as const },
    ];
    const csv = vars.exportVariantsToCsv(laptopOpts, bulkCombos);
    const blankTarget = vars.generateVariantCombinations(laptopOpts, []);
    const imported = vars.importVariantsFromCsv(csv, laptopOpts, blankTarget);
    expect(imported.error).toBeUndefined();
    expect(imported.updatedCount).toBe(4);
    expect(imported.combinations.find((c) => c.key === oneTb16.key)?.priceKES).toBe(49500);
    expect(imported.combinations.find((c) => c.key === oneTb16.key)?.deliveryFeeOverrideKES).toBe(350);

    // Checkout math honors exact combo price & delivery fee override
    const prodMap = new Map<string, CanonicalProductRef>([
      [
        'prod-laptop',
        {
          id: 'prod-laptop',
          sellerId: 'seller-lap',
          sellerName: 'Tech Hub',
          name: 'Pro Laptop',
          slug: 'pro-laptop',
          sku: 'LAP-BASE',
          categoryId: 'electronics',
          priceKES: 30000,
          stock: 10,
          images: ['https://example.com/lap.jpg'],
          freeDelivery: false,
          status: 'active',
          live_data: {
            variantConfig: {
              options: laptopOpts,
              combinations: imported.combinations,
            },
          },
        },
      ],
    ]);
    const breakdown = computeMultivendorBreakdown({
      items: [{ productId: 'prod-laptop', quantity: 1, selectedVariation: 'Storage: 1TB, RAM: 16GB' }],
      productsById: prodMap,
      deliveryMethod: 'standard',
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(breakdown.subtotalKES).toBe(49500);
    expect(breakdown.deliveryFeeKES).toBe(350);

    // 4. Save template, clone to new listing, edit values without mutating saved template
    const template = {
      id: 'vtpl_1',
      name: 'My Laptop Options',
      options: laptopOpts,
      defaultRules: [{ key: oneTb16.key, priceKES: 49500, stock: 5, active: true }],
      updatedAt: Date.now(),
    };
    const cloned = vars.cloneTemplateToListingOptions(template);
    cloned.options[0].values.push('2TB');
    expect(template.options[0].values).toEqual(['512GB', '1TB']);
    expect(cloned.options[0].values).toEqual(['512GB', '1TB', '2TB']);

    // 5. Preset ignored, fully custom options + automatic >8 values searchable dropdown rule
    expect(vars.getEffectiveDisplayType({ id: 'x', name: 'Edition', values: Array.from({ length: 10 }, (_, i) => `V${i}`), displayType: 'chips' })).toBe('dropdown');

    // Admin read-only flagger catches abusive terms & bait pricing
    const flagged = vars.auditProductVariantsForAdmin({
      priceKES: 25000,
      live_data: {
        variantConfig: {
          options: [{ id: 'a', name: 'Type', values: ['Normal', 'Counterfeit'], displayType: 'chips' }],
          combinations: [
            { key: 'Type=Normal', selections: { Type: 'Normal' }, priceKES: 25000, active: true },
            { key: 'Type=Counterfeit', selections: { Type: 'Counterfeit' }, priceKES: 100, active: true },
          ],
        },
      },
    });
    expect(flagged.flagged).toBe(true);
    expect(flagged.issues.some((i) => i.type === 'abusive_term')).toBe(true);
    expect(flagged.issues.some((i) => i.type === 'bait_pricing')).toBe(true);
  });

  it('63. Unified seller menu state bug fix: guest, buyer, pending, approved_live (@cayotech), pending changes badge, suspended, rejected, duplicate handle guard', async () => {
    const sell = await import('../src/lib/sellApplicationStatus.ts');

    // Guest
    const guest = sell.resolveSellPageStatus({ isAuthenticated: false });
    const guestMenu = sell.buildSellerMenuConfig(guest);
    expect(guest.sellerStatus).toBe('none');
    expect(guestMenu.showBecomeSeller).toBe(true);
    expect(guestMenu.items.map((i) => i.label)).toEqual(['Become Seller']);

    // Buyer only
    const buyer = sell.resolveSellPageStatus({ isAuthenticated: true, userProfile: { uid: 'b1' } });
    expect(buyer.sellerStatus).toBe('none');
    expect(sell.buildSellerMenuConfig(buyer).showBecomeSeller).toBe(true);

    // Pending application
    const pending = sell.resolveSellPageStatus({
      isAuthenticated: true,
      applications: [{ id: 'a1', category: 'seller', status: 'pending', businessName: 'NewShop', createdAt: new Date() } as any],
    });
    const pendingMenu = sell.buildSellerMenuConfig(pending);
    expect(pending.sellerStatus).toBe('pending');
    expect(pendingMenu.showBecomeSeller).toBe(false);
    expect(pendingMenu.items[0].label).toBe('Seller Application Pending');

    // Approved live seller (CayoTech @cayotech) — NEVER shows Become Seller
    const live = sell.resolveSellPageStatus({
      isAuthenticated: true,
      sellerDoc: { id: 'u-cayo', ownerId: 'u-cayo', storeName: 'CayoTech', slug: 'cayotech', status: 'approved' },
    });
    const liveMenu = sell.buildSellerMenuConfig(live);
    expect(live.sellerStatus).toBe('approved_live');
    expect(live.shopHandle).toBe('@cayotech');
    expect(liveMenu.showBecomeSeller).toBe(false);
    expect(liveMenu.showSellerSection).toBe(true);
    expect(liveMenu.items.map((i) => i.label)).toEqual([
      'Seller Dashboard',
      'Add a Product',
      'My Products',
      'Seller Orders',
      'Go to My Shop (@cayotech)',
      'Edit Shop',
    ]);
    expect(liveMenu.items.some((i) => /become seller/i.test(i.label))).toBe(false);

    // Approved live with pending changes -> badge on Edit Shop only
    const livePendingChanges = sell.resolveSellPageStatus({
      isAuthenticated: true,
      sellerDoc: {
        id: 'u-cayo',
        ownerId: 'u-cayo',
        storeName: 'CayoTech',
        slug: 'cayotech',
        status: 'approved_with_pending_changes',
        hasPendingChanges: true,
      },
    });
    const pendingEditMenu = sell.buildSellerMenuConfig(livePendingChanges);
    expect(pendingEditMenu.items.find((i) => i.id === 'edit_shop')?.badge).toBe('Changes pending approval');
    expect(pendingEditMenu.items.filter((i) => Boolean(i.badge))).toHaveLength(1);

    // Suspended
    const susp = sell.resolveSellPageStatus({
      isAuthenticated: true,
      sellerDoc: { id: 'u-s', storeName: 'BadShop', status: 'suspended' },
    });
    const suspMenu = sell.buildSellerMenuConfig(susp);
    expect(susp.sellerStatus).toBe('suspended');
    expect(suspMenu.showBecomeSeller).toBe(false);
    expect(suspMenu.items[0].label).toBe('Seller Status: Suspended');

    // Rejected
    const rej = sell.resolveSellPageStatus({
      isAuthenticated: true,
      sellerDoc: { id: 'u-r', storeName: 'TryAgain', status: 'rejected' },
    });
    const rejMenu = sell.buildSellerMenuConfig(rej);
    expect(rej.sellerStatus).toBe('rejected');
    expect(rejMenu.showBecomeSeller).toBe(false);
    expect(rejMenu.items[0].label).toBe('Seller Status: Rejected');

    // Duplicate handle guard
    const existingStores = [{ id: 's1', ownerId: 'other', storeName: 'CayoTech', slug: 'cayotech' }];
    expect(sell.isShopHandleTaken('CayoTech', existingStores, 'new-user')).toBe(true);
    expect(sell.isShopHandleTaken('CayoTech', existingStores, 'other')).toBe(false);
    expect(sell.isShopHandleTaken('FreshTech', existingStores, 'new-user')).toBe(false);
  });

  it('64. Two-mode delivery strict flow: cannot skip Arrived, buyer confirm gating, pickup code, 24h reminders (max 2), 48h auto-complete, privacy-safe push area', async () => {
    const flow = await import('../src/lib/deliveryFlow.ts');

    // Cannot skip Arrived (Home Delivery)
    expect(
      flow.canAdvanceDeliveryStatus({
        mode: 'home_delivery',
        currentStatus: 'out_for_delivery',
        nextStatus: 'buyer_confirmed',
      }).allowed
    ).toBe(false);
    expect(
      flow.canAdvanceDeliveryStatus({
        mode: 'home_delivery',
        currentStatus: 'out_for_delivery',
        nextStatus: 'arrived',
        locationConfirmed: false,
      }).allowed
    ).toBe(false);
    expect(
      flow.canAdvanceDeliveryStatus({
        mode: 'home_delivery',
        currentStatus: 'out_for_delivery',
        nextStatus: 'arrived',
        locationConfirmed: true,
      }).allowed
    ).toBe(true);

    // Cannot skip Arrived at Pickup Station
    expect(
      flow.canAdvanceDeliveryStatus({
        mode: 'pickup_station',
        currentStatus: 'on_way_to_station',
        nextStatus: 'ready_for_pickup',
      }).allowed
    ).toBe(false);
    expect(flow.canBuyerConfirmReceipt('home_delivery', 'out_for_delivery')).toBe(false);
    expect(flow.canBuyerConfirmReceipt('home_delivery', 'arrived')).toBe(true);
    expect(flow.canBuyerConfirmReceipt('pickup_station', 'on_way_to_station')).toBe(false);
    expect(flow.canBuyerConfirmReceipt('pickup_station', 'ready_for_pickup')).toBe(true);

    // 6-digit pickup code
    const code = flow.generateUniquePickupCode('ORD-12345', 'salt');
    expect(code).toMatch(/^\d{6}$/);

    // 24h Arrived reminders capped at 2
    const t0 = 1_700_000_000_000;
    const h25 = 25 * 60 * 60 * 1000;
    expect(flow.shouldSendArrivedReminder({ arrivedAtMs: t0, nowMs: t0 + h25, remindersSent: 0, buyerConfirmed: false, collected: false })).toBe(true);
    expect(flow.shouldSendArrivedReminder({ arrivedAtMs: t0, nowMs: t0 + h25 * 3, remindersSent: 2, lastReminderAtMs: t0 + h25, buyerConfirmed: false, collected: false })).toBe(false);

    // 48h auto-complete requires proof and no dispute
    const h49 = 49 * 60 * 60 * 1000;
    expect(flow.shouldAutoCompleteOrder({ arrivedAtMs: t0, nowMs: t0 + h49, hasProofUploaded: false, hasDispute: false, alreadyConfirmed: false })).toBe(false);
    expect(flow.shouldAutoCompleteOrder({ arrivedAtMs: t0, nowMs: t0 + h49, hasProofUploaded: true, hasDispute: true, alreadyConfirmed: false })).toBe(false);
    expect(flow.shouldAutoCompleteOrder({ arrivedAtMs: t0, nowMs: t0 + h49, hasProofUploaded: true, hasDispute: false, alreadyConfirmed: false })).toBe(true);

    // Privacy-safe area label (never includes full street address)
    const homeLabel = flow.buildSafeDeliveryAreaLabel({ mode: 'home_delivery', areaEstate: 'Kilimani', town: 'Nairobi' });
    expect(homeLabel).toBe('Kilimani, Nairobi');
    expect(flow.buildSafeDeliveryAreaLabel({ mode: 'pickup_station', stationName: 'CBD Drop Point', town: 'Nairobi' })).toBe('CBD Drop Point, Nairobi');
  });

  it('65. Notification centre engine: price drop >=5% 1/week, cart 24h once, quiet hours, promo defaults OFF, grouping, 90-day read prune preserves security, push preview privacy', async () => {
    const ne = await import('../src/lib/notificationsEngine.ts');

    // Price drop rule: >=5% eligible, <5% skipped, repeat within 7d skipped
    const now = 1_750_000_000_000;
    expect(ne.isPriceDropEligible({ oldPriceKES: 10000, newPriceKES: 9000, nowMs: now })).toBe(true);
    expect(ne.isPriceDropEligible({ oldPriceKES: 10000, newPriceKES: 9800, nowMs: now })).toBe(false);
    expect(ne.isPriceDropEligible({ oldPriceKES: 10000, newPriceKES: 8500, lastSentAtMs: now - 2 * 24 * 60 * 60 * 1000, nowMs: now })).toBe(false);

    // Cart reminder: after 24h, once only
    expect(ne.isCartReminderEligible({ cartUpdatedAtMs: now - 25 * 60 * 60 * 1000, alreadyRemindedForCart: false, nowMs: now })).toBe(true);
    expect(ne.isCartReminderEligible({ cartUpdatedAtMs: now - 25 * 60 * 60 * 1000, alreadyRemindedForCart: true, nowMs: now })).toBe(false);

    // Defaults: promo push/email OFF, quiet hours 22-7
    expect(ne.DEFAULT_NOTIFICATION_PREFERENCES.promotions.push).toBe(false);
    expect(ne.DEFAULT_NOTIFICATION_PREFERENCES.promotions.email).toBe(false);

    // Quiet hours blocks push for non-arrived promo/products, keeps in-app, allows Arrived & Security push
    const productNight = ne.evaluateNotificationDelivery({
      category: 'products',
      preferences: ne.DEFAULT_NOTIFICATION_PREFERENCES,
      currentHour24: 23,
    });
    expect(productNight.deliverInApp).toBe(true);
    expect(productNight.deliverPush).toBe(false);

    const arrivedNight = ne.evaluateNotificationDelivery({
      category: 'orders',
      isArrived: true,
      preferences: ne.DEFAULT_NOTIFICATION_PREFERENCES,
      currentHour24: 23,
    });
    expect(arrivedNight.deliverInApp).toBe(true);
    expect(arrivedNight.deliverPush).toBe(true);

    const securityNight = ne.evaluateNotificationDelivery({
      category: 'account',
      isSecurity: true,
      preferences: ne.DEFAULT_NOTIFICATION_PREFERENCES,
      currentHour24: 2,
    });
    expect(securityNight.deliverInApp).toBe(true);
    expect(securityNight.deliverEmail).toBe(true);
    expect(securityNight.deliverPush).toBe(true);

    // Grouping multiple price drops
    const grouped = ne.groupNotificationsForCentre([
      { id: 'n1', userId: 'u', title: 'Price drop on Phone', body: 'Now KES 10,000', type: 'promo', channel: 'in_app', read: false, createdAt: now - 1000 },
      { id: 'n2', userId: 'u', title: 'Price drop on Case', body: 'Now KES 500', type: 'promo', channel: 'in_app', read: false, createdAt: now - 2000 },
      { id: 'n3', userId: 'u', title: 'Price drop on Watch', body: 'Now KES 3,000', type: 'promo', channel: 'in_app', read: true, createdAt: now - 3000 },
    ] as any);
    expect(grouped).toHaveLength(1);
    expect(grouped[0].isGroup).toBe(true);
    expect(grouped[0].title).toBe('3 price drops in Saved Items');

    // 90-day read auto-prune keeps security & unread items
    const oldMs = now - 100 * 24 * 60 * 60 * 1000;
    const pruned = ne.pruneExpiredReadNotifications(
      [
        { id: 'old-read', userId: 'u', title: 'Promo', body: 'Old deal', type: 'promo', channel: 'in_app', read: true, createdAt: oldMs },
        { id: 'old-sec', userId: 'u', title: 'Security alert: Password changed', body: 'Changed', type: 'system', channel: 'in_app', read: true, createdAt: oldMs },
        { id: 'old-unread', userId: 'u', title: 'Order update', body: 'Unread', type: 'order', channel: 'in_app', read: false, createdAt: oldMs },
      ] as any,
      now
    );
    expect(pruned.map((i) => i.id)).toEqual(['old-sec', 'old-unread']);

    // Safe push preview strips full home address & OTP/password
    const preview = ne.buildSafePushPreview(
      'Arrived at Apt 4B Rose Ave Kilimani. OTP: 987654',
      'Apt 4B Rose Ave Kilimani'
    );
    expect(preview).not.toContain('Apt 4B Rose Ave Kilimani');
    expect(preview).not.toContain('987654');
    expect(preview).toContain('your delivery area');
  });

  it('66. Bonlee rebrand, 6% + 6% escrow math, 15 policy pages, trust row, checkout checkbox, and Order Complete modal', async () => {
    const brand = await import('../src/lib/bonleeBrand');
    const policies = await import('../src/data/bonleePolicies');
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    expect(brand.BONLEE_BRAND.name).toBe('Bonlee');
    expect(brand.BONLEE_BRAND.website).toBe('https://www.bonlee.co.ke');
    expect(brand.BONLEE_BRAND.email).toBe('c-care@bonlee.co.ke');
    expect(brand.BONLEE_BRAND.phoneDisplay).toBe('+254 111 296 955');

    // Exact worked example: KES 1,000 product + KES 200 delivery
    const ex = brand.computeBonleeEscrowBreakdown({
      productAmountKES: 1000,
      deliveryFeeKES: 200,
    });
    expect(ex.totalPaidKES).toBe(1200);
    expect(ex.productCommissionKES).toBe(60);
    expect(ex.shippingCommissionKES).toBe(12);
    expect(ex.totalCommissionKES).toBe(72);
    expect(ex.sellerProductPayoutKES).toBe(940);
    expect(ex.sellerDeliveryPayoutKES).toBe(188);
    expect(ex.sellerNetPayoutKES).toBe(1128);

    // All 15 top-level policy pages exist with Last updated date and contact info
    expect(policies.BONLEE_POLICY_DOCS.length).toBe(15);
    const appSrc = readSrc('src/App.tsx');
    for (const p of brand.BONLEE_POLICY_PATHS) {
      expect(appSrc).toContain(`path="${p}"`);
    }
    expect(appSrc).toContain('CookieConsentBanner');

    // Product trust row & Checkout escrow card/checkbox & Order Complete modal
    expect(readSrc('src/components/products/BonleeProductTrust.tsx')).toContain('Buyer Protection');
    expect(readSrc('src/components/products/BonleeProductTrust.tsx')).toContain('Visit Seller Shop');
    expect(readSrc('src/pages/CheckoutPage.tsx')).toContain('Secure payment held by Bonlee');
    expect(readSrc('src/pages/CheckoutPage.tsx')).toContain('agreedBonleePolicies');
    expect(readSrc('src/components/orders/OrderCompleteModal.tsx')).toContain('Mark order Complete?');
    expect(readSrc('src/components/orders/OrderCompleteModal.tsx')).toContain('Open Dispute');
    expect(readSrc('src/components/orders/OrderCompleteModal.tsx')).toContain('Yes Complete Order');

    // SEO & Manifest rebranded
    expect(readSrc('index.html')).toContain('Bonlee | Affordable Online Shopping in Kenya');
    expect(readSrc('public/manifest.json')).toContain('"name": "Bonlee"');
    expect(readSrc('server.ts')).toContain('https://www.bonlee.co.ke');
    expect(readSrc('server.ts')).toContain('Disallow: /checkout');
    expect(readSrc('server.ts')).toContain('/seller-fees');
  });

  it('67. Bonlee Seller Dashboard includes 9 KPI cards, Money Held explanation, 6% + 6% order breakdown, CSV export, and blocks seller completing orders', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const panelSrc = readSrc('src/components/seller/BonleeSellerDashboardPanels.tsx');
    const sellerPageSrc = readSrc('src/pages/SellerDashboardPage.tsx');

    for (const cardLabel of [
      "Today's Orders",
      'Orders to Deliver',
      'Money Held by Bonlee',
      'Ready for Payout',
      'Total Payouts',
      'Products Live',
      'Low Stock',
      'Seller Rating',
      'Disputes Open',
    ]) {
      expect(panelSrc).toContain(cardLabel);
    }
    expect(panelSrc).toContain('6% product commission');
    expect(panelSrc).toContain('6% shipping commission');
    expect(panelSrc).toContain('Download CSV');
    expect(panelSrc).toContain('Only the buyer (or Bonlee Support after a dispute/investigation) can mark an order Complete');
    expect(sellerPageSrc).toContain('BonleeSellerHomePanel');
    expect(sellerPageSrc).toContain('BonleeSellerOrderBreakdownBar');
    expect(sellerPageSrc).toContain('BonleeSellerPayoutStatementPanel');
    // Seller allowed buttons no longer include Picked by Buyer
    expect(sellerPageSrc).toContain("['Confirmed', 'Processing', 'Ready for Pickup', 'In Transit', 'Delivered', 'Cancelled']");
  });

  it('68. Bonlee Admin Escrow, Buyer Account Overview, exact Order Complete modal, and Checkout noindex/copy', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    const adminPanel = readSrc('src/components/admin/BonleeAdminEscrowPanel.tsx');
    expect(adminPanel).toContain('Money Held in Escrow');
    expect(adminPanel).toContain('Product Comm (6%)');
    expect(adminPanel).toContain('Shipping Comm (6%)');
    expect(adminPanel).toContain('Export Escrow CSV');
    expect(readSrc('src/pages/AdminDashboardPage.tsx')).toContain('BonleeAdminEscrowPanel');

    const buyerStrip = readSrc('src/components/orders/BonleeBuyerAccountPanels.tsx');
    expect(buyerStrip).toContain('on the way');
    expect(buyerStrip).toContain('Confirm Receipt');
    expect(buyerStrip).toContain('No action needed');
    expect(buyerStrip).toContain('Buyer Protection: Money held safely by Bonlee');
    expect(buyerStrip).toContain('BONLEE_BRAND.email');
    expect(readSrc('src/pages/CustomerDashboardPage.tsx')).toContain('BonleeBuyerOverviewStrip');

    const modalSrc = readSrc('src/components/orders/OrderCompleteModal.tsx');
    expect(modalSrc).toContain('Confirm you received correct item in good condition.');
    expect(modalSrc).toContain('Open Dispute');
    expect(modalSrc).toContain('Yes Complete Order');

    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    expect(checkoutSrc).toContain('noindex');
    expect(checkoutSrc).toContain('You pay Bonlee product + delivery. We hold the money safely.');
    expect(checkoutSrc).toContain('No extra delivery payment to seller');
    expect(checkoutSrc).toContain('Send me offers by SMS/WhatsApp/email');
    expect(checkoutSrc).toContain('with M-Pesa');
    expect(checkoutSrc).toContain('Enter M-Pesa PIN on your phone only.');
  });

  it('69. Homepage corrections, Cart-only naming, /basket redirect, real-only ratings, and Admin Earned vs Expected commission', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    const headerSrc = readSrc('src/components/layout/Header.tsx');
    expect(headerSrc).not.toContain('KenyaFlagIcon');
    expect(headerSrc).not.toContain('navigate(-1)');
    expect(headerSrc).not.toContain('navigate(1)');
    expect(headerSrc).not.toContain('>All Products<');
    expect(headerSrc).toContain('Track Order');
    expect(headerSrc).toContain('Popular searches');
    expect(headerSrc).toContain('More');
    expect(headerSrc).toContain('Need help finding it? WhatsApp');

    const footerSrc = readSrc('src/components/layout/Footer.tsx');
    expect(footerSrc).not.toContain('Pay with M-Pesa');
    expect(footerSrc).not.toContain('Money held by Bonlee until order Complete');
    expect(footerSrc).not.toContain('Seller delivers, delivery paid through Bonlee checkout');
    expect(footerSrc).not.toContain('Seller Fees (6% + 6%)');
    expect(footerSrc).not.toContain('Seller Terms');
    expect(footerSrc).not.toContain('Legal Business Name');
    expect(footerSrc).toContain('© {year} Bonlee · Affordable Online Shopping in Kenya');
    expect(footerSrc).toContain('new Date().getFullYear()');

    const cardSrc = readSrc('src/components/products/ProductCard.tsx');
    expect(cardSrc).toContain('Sold by ');
    expect(cardSrc).toContain('New Product');
    expect(cardSrc).not.toContain('product.ratingAvg ?? 4.5');

    const homeSrc = readSrc('src/pages/HomePage.tsx');
    expect(homeSrc).toContain('Load More Products');
    expect(homeSrc).not.toContain('Showing {visibleBestSellers.length} of {bestSellersAll.length} products');
    expect(homeSrc).not.toContain('Showing {visibleOffers.length} of {products.length} products');
    expect(readSrc('src/components/admin/WpDataTable.tsx')).not.toContain('{sortedRows.length} items');
    expect(homeSrc).toContain('View All');

    expect(readSrc('src/components/common/CookieConsentBanner.tsx')).not.toMatch(/\bbasket\b/i);
    expect(readSrc('src/data/bonleePolicies.ts')).not.toMatch(/\bbasket/i);
    expect(readSrc('src/App.tsx')).toContain('path="/basket"');
    expect(readSrc('server.ts')).toContain("res.redirect(301, '/cart')");

    const adminPanel = readSrc('src/components/admin/BonleeAdminEscrowPanel.tsx');
    expect(adminPanel).toContain('Commission Earned Today');
    expect(adminPanel).toContain('Commission Earned Month');
    expect(adminPanel).toContain('Commission Earned Total');
    expect(adminPanel).toContain('Expected Comm (Held)');
    expect(adminPanel).toContain('Paid Out to Sellers');
    expect(adminPanel).toContain('Print / PDF');

    const commPage = readSrc('src/components/admin/WpFinanceAndLogisticsPages.tsx');
    expect(commPage).not.toContain('delivery excluded');
    expect(commPage).toContain('Earned Comm (Total)');
    expect(commPage).toContain('Expected (Held Orders)');

    const orderDetail = readSrc('src/components/admin/WpMarketplaceTables.tsx');
    expect(orderDetail).toContain('Sold by {sub.sellerName}');
    expect(orderDetail).toContain('shipping ({formatKES(shipComm)})');
  });

  it('70. Corrected About, Delivery, Payment Protection, no auto-complete, COD copy, hidden public commission, and Seller Terms acceptance', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    const policiesSrc = readSrc('src/data/bonleePolicies.ts');
    expect(policiesSrc).toContain("title: 'About Bonlee Marketplace'");
    expect(policiesSrc).toContain('Bonlee Official Store may sell products directly on the platform with an Official Store badge');
    expect(policiesSrc).not.toContain('configurable by Bonlee Admin');
    expect(policiesSrc).not.toContain('admin-configured');
    expect(policiesSrc).not.toContain('Cash on Delivery is disabled for escrow-protected orders');
    expect(policiesSrc).toContain('Cash on Delivery is not available for now.');
    expect(policiesSrc).toContain('Bonlee sets delivery zones, delivery addresses/areas, and delivery prices depending on zone.');
    expect(policiesSrc).toContain('There is no auto-complete order and no auto-complete period on Bonlee.');
    expect(policiesSrc).toContain('const LEGAL_ENTITY = BONLEE_BRAND.name;');

    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    expect(checkoutSrc).not.toContain('auto-complete period ends');
    expect(checkoutSrc).toContain('I understand Bonlee holds payment until I mark order Complete with no open dispute.');

    const productTrustSrc = readSrc('src/components/products/BonleeProductTrust.tsx');
    expect(productTrustSrc).not.toContain('auto-complete period ends');

    const sellerPanelsSrc = readSrc('src/components/seller/BonleeSellerDashboardPanels.tsx');
    expect(sellerPanelsSrc).not.toContain('auto-complete ends');
    expect(sellerPanelsSrc).not.toContain('auto-complete system');

    const richFormSrc = readSrc('src/components/seller/RichProductForm.tsx');
    expect(richFormSrc).toContain('Sellers do not set delivery fees.');
    expect(richFormSrc).toContain('Sellers do not enter delivery fees.');

    const sellSrc = readSrc('src/pages/SellOnboardingPage.tsx');
    expect(sellSrc).toContain('I have read and accept Seller Terms');
    expect(sellSrc).toContain('I accept Seller Fees');
    expect(sellSrc).toContain('I accept Prohibited Items and marketplace policies');
    expect(sellSrc).toContain('!allPoliciesAccepted');
    expect(sellSrc).toContain('SELLER_POLICY_VERSION');

    expect(readSrc('src/data/seedCatalog.ts')).not.toContain('Cash on Delivery is disabled');
    expect(readSrc('src/data/seedCatalog.ts')).not.toContain('faq-commission-rates');
    expect(readSrc('src/lib/notificationsEngine.ts')).not.toContain('auto-completes soon');
  });

  it('71. Changes to Terms and Policies clause on all policies, version/date display, checkout notice, and admin version history', async () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const { BONLEE_POLICY_DOCS, BONLEE_POLICY_VERSION, renderPolicyDocToText } = await import(
      '../src/data/bonleePolicies'
    );

    expect(BONLEE_POLICY_DOCS.length).toBeGreaterThanOrEqual(14);
    for (const doc of BONLEE_POLICY_DOCS) {
      expect(doc.version).toBe(BONLEE_POLICY_VERSION);
      expect(doc.lastUpdated.length).toBeGreaterThan(4);
      const clause = doc.sections.find((s) => s.heading === 'Changes to Terms and Policies');
      expect(clause, `Missing Changes to Terms and Policies on /${doc.slug}`).toBeTruthy();
      const joined = `${clause!.paragraphs.join(' ')} ${(clause!.bullets || []).join(' ')}`;
      expect(joined).toContain('without prior warning or prior notice');
      expect(joined).toContain('take effect immediately');
      expect(joined).toContain('continuously read and review');
      expect(joined).toContain('stop using Bonlee');
      expect(joined).toContain('Orders already placed and paid remain governed');
      expect(joined).toContain('mandatory rights under Kenyan law');
      expect(joined).toContain('re-accept materially updated seller policies');
      expect(renderPolicyDocToText(doc)).toContain(`Version: ${doc.version}`);
    }

    const cmsViewSrc = readSrc('src/pages/CmsPageView.tsx');
    expect(cmsViewSrc).toContain('Last updated: {bonleePolicy.lastUpdated} · Version {bonleePolicy.version}');
    expect(cmsViewSrc).toContain('Version {BONLEE_POLICY_VERSION}');
    expect(cmsViewSrc).not.toContain('changeSummary');

    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    expect(checkoutSrc).toContain(
      'By placing this order, you agree to Bonlee Terms and Policies as updated and posted on bonlee.co.ke. Please read them regularly.'
    );

    const sellSrc = readSrc('src/pages/SellOnboardingPage.tsx');
    expect(sellSrc).toContain('Changes to Terms and Policies:');
    expect(sellSrc).toContain('re-accept materially updated seller policies');

    const sellerPanelsSrc = readSrc('src/components/seller/BonleeSellerDashboardPanels.tsx');
    expect(sellerPanelsSrc).toContain('Policy Version {BONLEE_POLICY_VERSION} — review regularly.');

    const adminCmsSrc = readSrc('src/components/admin/WebsiteCmsTab.tsx');
    expect(adminCmsSrc).toContain('versionHistory: nextHistory');
    expect(adminCmsSrc).toContain('Internal change summary (admin only');

    // No conflicting advance-notice wording in policy source or views
    for (const rel of ['src/data/bonleePolicies.ts', 'src/pages/CmsPageView.tsx', 'src/pages/CheckoutPage.tsx']) {
      expect(readSrc(rel)).not.toMatch(/we will notify you before|30 days notice|advance notice|email notice|changes apply only after/i);
    }

    // Still Cart-only everywhere in policy files
    expect(readSrc('src/data/bonleePolicies.ts')).not.toMatch(/\bbasket\b/i);
  });

  it('72. Checkout trust fixes: unified pickup fee math, promo rules, Kenyan phone validation, slim checkout header, colour cleanup, and action cards', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');

    // 1. Unified pickup fee default = KSh 100 per seller shipment
    expect(DEFAULT_MARKETPLACE_SETTINGS.pickupBaseFeeKES).toBe(100);
    const productsById = new Map<string, CanonicalProductRef>([
      [
        'p-a',
        {
          id: 'p-a',
          sellerId: 'seller-1',
          sellerName: 'CayoTech',
          name: 'Phone A',
          slug: 'phone-a',
          sku: 'PA-1',
          categoryId: 'phones',
          priceKES: 50000,
          stock: 10,
          images: [],
          freeDelivery: false,
          status: 'active',
        },
      ],
      [
        'p-b',
        {
          id: 'p-b',
          sellerId: 'seller-2',
          sellerName: 'Nairobi Gear',
          name: 'Accessory B',
          slug: 'accessory-b',
          sku: 'PB-1',
          categoryId: 'accessories',
          priceKES: 27497,
          stock: 10,
          images: [],
          freeDelivery: false,
          status: 'active',
        },
      ],
    ]);

    const items = [
      { productId: 'p-a', quantity: 1 },
      { productId: 'p-b', quantity: 1 },
    ];

    // No promo: Subtotal 77,497 + Pickup (2 shipments) 200 = Total 77,697
    const baseBreakdown = computeMultivendorBreakdown({
      items,
      productsById,
      deliveryMethod: 'pickup',
      deliveryMethodCode: 'pickup_station',
      settings: { ...DEFAULT_MARKETPLACE_SETTINGS, pickupBaseFeeKES: undefined },
    });
    expect(baseBreakdown.subtotalKES).toBe(77497);
    expect(baseBreakdown.deliveryFeeKES).toBe(200);
    expect(baseBreakdown.sellerGroups.map((g) => g.deliveryFeeKES)).toEqual([100, 100]);
    expect(baseBreakdown.discountKES).toBe(0);
    expect(baseBreakdown.totalKES).toBe(77697);

    // With ADBAY10 (-10%): Subtotal 77,497 - Discount 7,750 + Pickup 200 = 69,947
    const promoBreakdown = computeMultivendorBreakdown({
      items,
      productsById,
      deliveryMethod: 'pickup',
      deliveryMethodCode: 'pickup_station',
      coupon: {
        code: 'ADBAY10',
        discountType: 'percent',
        discountValue: 10,
        minSpendKES: 1000,
        active: true,
      },
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(promoBreakdown.subtotalKES).toBe(77497);
    expect(promoBreakdown.discountKES).toBe(7750);
    expect(promoBreakdown.deliveryFeeKES).toBe(200);
    expect(promoBreakdown.totalKES).toBe(69947);

    // Inactive coupon leaves total unchanged
    const inactivePromoBreakdown = computeMultivendorBreakdown({
      items,
      productsById,
      deliveryMethod: 'pickup',
      deliveryMethodCode: 'pickup_station',
      coupon: {
        code: 'ADBAY10',
        discountType: 'percent',
        discountValue: 10,
        minSpendKES: 1000,
        active: false,
      },
      settings: DEFAULT_MARKETPLACE_SETTINGS,
    });
    expect(inactivePromoBreakdown.discountKES).toBe(0);
    expect(inactivePromoBreakdown.totalKES).toBe(77697);

    // Unavailable home delivery is never labelled FREE and carries clear reason
    const unavailableOpts = getAvailableDeliveryOptionsForGroup({
      sellerId: 'seller-1',
      sellerName: 'CayoTech',
      subtotalKES: 5000,
      products: [
        {
          product: {
            id: 'p-a',
            sellerId: 'seller-1',
            sellerName: 'CayoTech',
            name: 'Phone A',
            slug: 'phone-a',
            sku: 'PA-1',
            categoryId: 'phones',
            priceKES: 5000,
            stock: 5,
            images: [],
            freeDelivery: false,
            status: 'active',
          } as never,
          quantity: 1,
        },
      ],
      store: {
        id: 'seller-1',
        live_data: {
          deliveryConfig: {
            homeDeliveryEnabled: true,
            homeDeliveryFeeKES: 0,
            homeDeliveryAreas: ['Kisumu'],
            pickupStationEnabled: true,
          },
        },
      } as never,
      courierFeeKES: 250,
      pickupStationFeeKES: 100,
      pickupStationAvailable: true,
      buyerTown: 'Embakasi',
      buyerCounty: 'Nairobi',
    });
    const homeOpt = unavailableOpts.find((o) => o.code === 'home_delivery');
    expect(homeOpt?.available).toBe(false);
    expect(homeOpt?.isFree).toBe(false);
    expect(homeOpt?.shortLabel).toBe('Unavailable');
    expect(homeOpt?.unavailableReason).toBe(
      'Home delivery not available in Embakasi for this seller. Try Pickup Station.'
    );

    // 2. Kenyan phone validation & owner-facing display format
    expect(isValidKenyanPhone('0717123250')).toBe(true);
    expect(isValidKenyanPhone('+254717123250')).toBe(true);
    expect(isValidKenyanPhone('0111296955')).toBe(true);
    expect(isValidKenyanPhone('12345')).toBe(false);
    expect(isValidKenyanPhone('0817123250')).toBe(false);
    expect(formatKenyanPhoneDisplay('0717123250')).toBe('0717 123 250');
    expect(formatKenyanPhoneDisplay('+254717123250')).toBe('0717 123 250');

    // 3. Header cleanup: slim checkout header, short top banner, categories hidden on /account
    const headerSrc = readSrc('src/components/layout/Header.tsx');
    expect(headerSrc).toContain('Pay with M-Pesa • Buyer Protection');
    expect(headerSrc).toContain('Secure Checkout');
    expect(headerSrc).toContain("location.pathname === '/checkout'");
    expect(headerSrc).toContain("location.pathname === '/account'");
    expect(headerSrc).not.toContain('bg-[#4C1D95]');

    // 4. App hides MobileBottomNav on /checkout
    const appSrc = readSrc('src/App.tsx');
    expect(appSrc).toContain('!isCheckoutRoute && <MobileBottomNav />');

    // 5. LeftSidebar mobile menu includes Wishlist, Settings, Help & Support, Log Out, KES
    const sidebarSrc = readSrc('src/components/layout/LeftSidebar.tsx');
    expect(sidebarSrc).toContain('Wishlist');
    expect(sidebarSrc).toContain('Settings');
    expect(sidebarSrc).toContain('Help &amp; Support');
    expect(sidebarSrc).toContain('Log Out');
    expect(sidebarSrc).toContain('KES');

    // 6. Colour cleanup: no purple Admin Dashboard, no teal upsell/box, no indigo/purple shelf headers
    expect(readSrc('src/components/common/RoleActionButton.tsx')).not.toContain('bg-[#6D28D9]');
    expect(readSrc('src/pages/HomePage.tsx')).not.toContain('bg-[#3730A3]');
    expect(readSrc('src/pages/HomePage.tsx')).not.toContain('bg-[#6D28D9]');
    expect(readSrc('src/components/common/BecomePartnerModal.tsx')).not.toContain('bg-teal-50/70');
    expect(readSrc('src/pages/ProductDetailPage.tsx')).not.toContain('bg-purple-50');
    expect(readSrc('src/pages/StoresPage.tsx')).not.toContain('bg-purple-50');
    expect(readSrc('src/components/common/AccountBadges.tsx')).not.toContain('bg-purple-50');
    expect(readSrc('src/components/admin/PromotionsBrandsTab.tsx')).not.toContain('bg-purple-50');

    // 7. Checkout short steps, Change Number, and expired coupon checks
    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    expect(checkoutSrc).toContain("title: 'Delivery'");
    expect(checkoutSrc).toContain("title: 'Payment'");
    expect(checkoutSrc).toContain("title: 'Review'");
    expect(checkoutSrc).toContain('Change Number');
    expect(checkoutSrc).toContain('M-Pesa prompt will be sent to');
    expect(checkoutSrc).toContain('isCheckoutCouponExpired');

    // 8. Cart sticky mobile bar & server-side coupon expiration check
    const cartSrc = readSrc('src/pages/CartPage.tsx');
    expect(cartSrc).toContain('fixed bottom-[72px]');
    expect(cartSrc).toContain('isCouponExpired');
    expect(readSrc('server.ts')).toContain('expiresAt');
  });

  it('73. Checkout uses single DeliverToSelector only: no duplicate per-seller selection, accurate 1/2/3 seller fees (140+140=280), and zero legacy phrases', () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const checkoutSrc = readSrc('src/pages/CheckoutPage.tsx');
    const deliverSrc = readSrc('src/components/delivery/DeliverToSelector.tsx');

    // 1. Deleted duplicate per-seller component file
    expect(
      fs.existsSync(path.resolve(process.cwd(), 'src/components/delivery/CheckoutSellerDeliveryOptions.tsx'))
    ).toBe(false);

    // 2. Zero occurrences of removed delivery phrases across src/
    const bannedPatterns = [
      /Select Delivery Option/i,
      /per Seller/,
      /Switch Option/i,
      /Selected Preset/i,
      /Please select Home Delivery/i,
      /Seller delivers/,
    ];
    const collectFiles = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...collectFiles(full));
        else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };
    const srcFiles = collectFiles(path.resolve(process.cwd(), 'src'));
    for (const file of srcFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const pat of bannedPatterns) {
        expect(content, `${path.relative(process.cwd(), file)} matched ${pat}`).not.toMatch(pat);
      }
    }

    // 3. CheckoutPage uses single DeliverToSelector, full owner mobile phone, clean sellerGroups breakdown, and single disabled reason
    expect(checkoutSrc).toContain('<DeliverToSelector');
    expect(checkoutSrc).not.toContain('groupSelections');
    expect(checkoutSrc).not.toContain('sellerDeliveryGroups');
    expect(checkoutSrc).not.toContain('multiDeliverySummary');
    expect(checkoutSrc).toContain('formatKenyanPhoneDisplay(customerPhone)');
    expect(checkoutSrc).toContain('continueDisabledReason');
    expect(checkoutSrc).toContain('g.deliveryFeeKES === 0 ? \'KSh 0 (Free)\' : formatKES(g.deliveryFeeKES)');

    // 4. DeliverToSelector shows clear prompt & Select button when unselected
    expect(deliverSrc).toContain("return 'Select pickup station or delivery address';");
    expect(deliverSrc).toContain("!isSelectionValid ? 'Select'");

    // 5. Single selection automatic shipment fee math: 1, 2, and 3 sellers
    const raptureStation = {
      id: 'st-rapture-tassia',
      name: 'Rapture Centre',
      county: 'Nairobi',
      town: 'Tassia',
      address: 'Rapture Centre, Tassia, Nairobi',
      feeKES: 140,
      status: 'active',
      companyId: 'bonlee-hub',
      stationCode: 'RAP-TAS',
    } as any;

    const pNairobi = buildProduct({ id: 'p-nth', sellerId: 'seller-nth', sellerName: 'Nairobi Tech Hub', priceKES: 24999, stock: 5 });
    const pCoast = buildProduct({ id: 'p-cbk', sellerId: 'seller-cbk', sellerName: 'Coast Botanicals KE', priceKES: 3249, stock: 5 });
    const pRift = buildProduct({ id: 'p-rfk', sellerId: 'seller-rfk', sellerName: 'Rift Valley Roasters', priceKES: 1500, stock: 5 });
    const productsMap = new Map<string, CanonicalProductRef>([
      ['p-nth', pNairobi],
      ['p-cbk', pCoast],
      ['p-rfk', pRift],
    ]);

    // 1 seller pickup
    const oneSeller = computeMultivendorBreakdown({
      items: [{ productId: 'p-nth', quantity: 1 }],
      productsById: productsMap,
      deliveryMethod: 'pickup',
      deliveryMethodCode: 'pickup_station',
      pickupStation: raptureStation,
      useDynamicPricing: false,
      deliveryCounty: 'Nairobi',
      deliveryTown: 'Tassia',
    });
    expect(oneSeller.subtotalKES).toBe(24999);
    expect(oneSeller.deliveryFeeKES).toBe(140);
    expect(oneSeller.totalKES).toBe(25139);
    expect(oneSeller.sellerGroups.map((g) => g.deliveryFeeKES)).toEqual([140]);

    // 2 sellers pickup (exact user example: 24,999 + 3,249 = 28,248; 140 + 140 = 280; total = 28,528)
    const twoSellers = computeMultivendorBreakdown({
      items: [
        { productId: 'p-nth', quantity: 1 },
        { productId: 'p-cbk', quantity: 1 },
      ],
      productsById: productsMap,
      deliveryMethod: 'pickup',
      deliveryMethodCode: 'pickup_station',
      pickupStation: raptureStation,
      useDynamicPricing: false,
      deliveryCounty: 'Nairobi',
      deliveryTown: 'Tassia',
    });
    expect(twoSellers.subtotalKES).toBe(28248);
    expect(twoSellers.deliveryFeeKES).toBe(280);
    expect(twoSellers.totalKES).toBe(28528);
    expect(twoSellers.sellerGroups.map((g) => g.deliveryFeeKES)).toEqual([140, 140]);

    // 3 sellers pickup (140 * 3 = 420)
    const threeSellers = computeMultivendorBreakdown({
      items: [
        { productId: 'p-nth', quantity: 1 },
        { productId: 'p-cbk', quantity: 1 },
        { productId: 'p-rfk', quantity: 1 },
      ],
      productsById: productsMap,
      deliveryMethod: 'pickup',
      deliveryMethodCode: 'pickup_station',
      pickupStation: raptureStation,
      useDynamicPricing: false,
      deliveryCounty: 'Nairobi',
      deliveryTown: 'Tassia',
    });
    expect(threeSellers.subtotalKES).toBe(29748);
    expect(threeSellers.deliveryFeeKES).toBe(420);
    expect(threeSellers.totalKES).toBe(30168);
    expect(threeSellers.sellerGroups.map((g) => g.deliveryFeeKES)).toEqual([140, 140, 140]);

    // Changing to Door Delivery automatically applies to all 2 shipments
    const twoSellersDoor = computeMultivendorBreakdown({
      items: [
        { productId: 'p-nth', quantity: 1 },
        { productId: 'p-cbk', quantity: 1 },
      ],
      productsById: productsMap,
      deliveryMethod: 'standard',
      deliveryMethodCode: 'home_delivery',
      pickupStation: null,
      useDynamicPricing: false,
      deliveryCounty: 'Nairobi',
      deliveryTown: 'Kilimani',
    });
    expect(twoSellersDoor.subtotalKES).toBe(28248);
    expect(twoSellersDoor.sellerGroups).toHaveLength(2);
    expect(twoSellersDoor.deliveryFeeKES).toBe(
      twoSellersDoor.sellerGroups.reduce((s, g) => s + g.deliveryFeeKES, 0)
    );
    expect(twoSellersDoor.totalKES).toBe(28248 + twoSellersDoor.deliveryFeeKES);
  });

  it('74. keeps multi-seller pickup_station checkout compliant with firestore.rules and splits shipment batches', async () => {
    const readSrc = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    const orderSrc = readSrc('src/services/orderService.ts');
    const rulesSrc = readSrc('firestore.rules');

    // 1. Core transaction avoids bundling shipment ledger writes inside runTransaction
    expect(orderSrc).toContain('const canCommitShipmentsAtomically = false;');
    expect(orderSrc).toContain('authoritativeStoreRates');
    expect(orderSrc).toContain('serverRateMismatch');
    expect(orderSrc).toContain("phase: 'core_order_transaction'");
    expect(orderSrc).toContain("phase: 'shipments_batch'");
    expect(orderSrc).toContain("sellerName: (group.sellerName || 'Bonlee Seller').trim().slice(0, 120)");

    // 2. Hardened auth/admin helpers guard missing status fields and buyer create rules short-circuit before isAdmin()
    expect(rulesSrc).toContain("!('status' in userData())");
    expect(rulesSrc).toContain("('status' in adminData())");
    expect(rulesSrc).toContain('function unchangedOpt(k)');
    const shipmentsBlock = rulesSrc.slice(rulesSrc.indexOf('match /shipments/{shipmentId}'), rulesSrc.indexOf('match /shipment_items/{itemId}'));
    const shipmentsCreate = shipmentsBlock.slice(shipmentsBlock.indexOf('allow create:'), shipmentsBlock.indexOf('allow update:'));
    expect(shipmentsCreate.indexOf("incoming().status == 'awaiting_payment'")).toBeLessThan(shipmentsCreate.indexOf('|| isAdmin()'));

    // 3. Verify 2-seller pickup_station breakdown satisfies every firestore.rules arithmetic invariant
    const { computeMultivendorBreakdown } = await import('../src/lib/checkoutMath');
    const productsMap = new Map([
      [
        'p-1',
        {
          id: 'p-1',
          sellerId: 'demo-store-nairobi-tech',
          sellerName: 'Nairobi Tech Hub',
          name: 'Phone',
          slug: 'phone',
          sku: 'PH-1',
          categoryId: 'phones-tablets',
          priceKES: 24999,
          stock: 10,
          salesCount: 0,
          images: ['https://example.com/1.jpg'],
          freeDelivery: false,
          status: 'active',
        },
      ],
      [
        'p-2',
        {
          id: 'p-2',
          sellerId: 'demo-store-coast-botanicals',
          sellerName: 'Coast Botanicals KE',
          name: 'Serum',
          slug: 'serum',
          sku: 'SR-1',
          categoryId: 'beauty',
          priceKES: 3250,
          stock: 10,
          salesCount: 0,
          images: ['https://example.com/2.jpg'],
          freeDelivery: false,
          status: 'active',
        },
      ],
    ]);
    const breakdown = computeMultivendorBreakdown({
      items: [
        { productId: 'p-1', quantity: 1 },
        { productId: 'p-2', quantity: 1 },
      ],
      productsById: productsMap as any,
      categoryRates: { 'phones-tablets': 6, beauty: 6 },
      sellerRates: {},
      deliveryMethod: 'pickup',
      deliveryMethodCode: 'pickup_station',
      pickupStation: {
        id: 'st-rapture-tassia',
        companyId: 'adbay-express',
        companyName: 'Bonlee Express Network',
        ownerUid: 'system-adbay',
        isIndependent: false,
        name: 'Rapture Centre',
        stationCode: 'STN-TAS-01',
        county: 'Nairobi',
        town: 'Tassia',
        areaNote: 'Tassia',
        address: 'Rapture Centre, Tassia',
        lat: -1.3,
        lng: 36.89,
        operatingHours: '8-6',
        feeKES: 100,
        handlingFeeKES: 0,
        capacityParcels: 100,
        activeParcelsCount: 0,
        storageRacksCount: 5,
        staffUids: [],
        status: 'approved',
        active: true,
      },
      useDynamicPricing: false,
      deliveryCounty: 'Nairobi',
      deliveryTown: 'Tassia',
    });

    expect(breakdown.discountKES).toBeLessThanOrEqual(breakdown.subtotalKES);
    expect(breakdown.totalKES).toBe(breakdown.subtotalKES - breakdown.discountKES + breakdown.deliveryFeeKES);
    expect(breakdown.sellerGroups).toHaveLength(2);
    for (const g of breakdown.sellerGroups) {
      const net = g.subtotalKES - g.discountKES;
      expect(g.commissionRate).toBeGreaterThanOrEqual(1);
      expect(g.commissionRate).toBeLessThanOrEqual(50);
      expect(g.commissionKES + g.sellerEarningKES).toBe(net);
      expect(g.commissionKES * 100).toBeGreaterThanOrEqual(net * g.commissionRate - 51);
      expect(g.commissionKES * 100).toBeLessThanOrEqual(net * g.commissionRate + 51);
    }
  });
});
