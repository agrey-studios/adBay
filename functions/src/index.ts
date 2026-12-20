import crypto from 'crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { onCall, onRequest, HttpsError } from 'firebase-functions/v2/https';
import { onDocumentUpdated } from 'firebase-functions/v2/firestore';

const app = initializeApp();
const DATABASE_ID =
  process.env.FIRESTORE_DATABASE_ID || 'ai-studio-remixadbaybuysel-e842da41-4fcb-4d31-8d6e-a1b08a95aab6';
const ADMIN_EMAIL = 'oumameshack@yahoo.com';
const ADMIN_TIER_ROLES = [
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
const db = getFirestore(app, DATABASE_ID);

async function syncAuthCustomClaims(
  uid: string,
  payload: {
    role: string;
    roles: string[];
    status: 'active' | 'suspended';
  }
): Promise<void> {
  try {
    const isSuspended = payload.status === 'suspended';
    const isAdminTier = !isSuspended && payload.roles.some((r) => ADMIN_TIER_ROLES.includes(r));
    const isSuperAdmin = !isSuspended && payload.roles.includes('super_admin');
    await getAuth(app).setCustomUserClaims(uid, {
      role: isSuspended ? 'customer' : payload.role,
      roles: isSuspended ? [] : payload.roles.slice(0, 10),
      adminTier: isAdminTier,
      isSuperAdmin,
      suspended: isSuspended,
    });
  } catch (err) {
    console.warn(`Custom claim sync skipped for ${uid}:`, err);
  }
}

async function assertActiveUser(uid: string, email?: string): Promise<void> {
  if (email === ADMIN_EMAIL) return;
  const userSnap = await db.collection('users').doc(uid).get();
  if (userSnap.exists && userSnap.data()?.status === 'suspended') {
    throw new HttpsError('permission-denied', 'Account is suspended.');
  }
}

async function assertPermission(
  uid?: string,
  email?: string,
  emailVerified?: boolean,
  requiredModule = 'overview',
  requiredAction = 'view'
): Promise<{ isSuperAdmin: boolean }> {
  if (!uid || !emailVerified) {
    throw new HttpsError('unauthenticated', 'Verified authentication required.');
  }
  await assertActiveUser(uid, email);
  if (email === ADMIN_EMAIL) return { isSuperAdmin: true };

  const adminSnap = await db.collection('admins').doc(uid).get();
  if (!adminSnap.exists) {
    throw new HttpsError('permission-denied', 'Administrator privileges required.');
  }
  const adm = adminSnap.data() as {
    status?: string;
    isSuperAdmin?: boolean;
    permissions?: string[];
  };
  if (adm.status === 'suspended') {
    throw new HttpsError('permission-denied', 'Administrative privileges suspended.');
  }
  if (adm.isSuperAdmin) return { isSuperAdmin: true };
  const perms = Array.isArray(adm.permissions) ? adm.permissions : [];
  const allowed =
    perms.includes('*:*') ||
    perms.includes(`${requiredModule}:${requiredAction}`) ||
    perms.includes(`${requiredModule}:manage`);
  if (!allowed) {
    throw new HttpsError('permission-denied', `Missing permission: ${requiredModule}:${requiredAction}`);
  }
  return { isSuperAdmin: false };
}

export const validateCheckoutAndReserveStock = onCall(
  { region: 'europe-west1' },
  async (request) => {
    if (!request.auth || !request.auth.token.email_verified) {
      throw new HttpsError('unauthenticated', 'Verified user session required.');
    }

    const uid = request.auth.uid;
    await assertActiveUser(uid, request.auth.token.email);
    const data = request.data as {
      items?: Array<{ productId: string; quantity: number; selectedVariation?: string }>;
      deliveryMethod?: 'standard' | 'express' | 'pickup';
      deliveryCounty?: string;
      deliveryAddressText?: string;
      customerName?: string;
      customerPhone?: string;
      paymentMethod?: 'mpesa_stk' | 'mpesa_paybill' | 'card' | 'cod';
      couponCode?: string;
    };

    if (!Array.isArray(data.items) || data.items.length === 0 || data.items.length > 50) {
      throw new HttpsError('invalid-argument', 'Provide between 1 and 50 cart items.');
    }
    for (const item of data.items) {
      if (
        !item ||
        typeof item.productId !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(item.productId) ||
        typeof item.quantity !== 'number' ||
        !Number.isFinite(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > 99
      ) {
        throw new HttpsError('invalid-argument', 'Invalid cart item identifier or quantity.');
      }
    }
    if (
      typeof data.customerName !== 'string' ||
      !data.customerName.trim() ||
      typeof data.customerPhone !== 'string' ||
      !data.customerPhone.trim() ||
      typeof data.deliveryAddressText !== 'string' ||
      !data.deliveryAddressText.trim() ||
      typeof data.deliveryCounty !== 'string' ||
      !data.deliveryCounty.trim()
    ) {
      throw new HttpsError('invalid-argument', 'Delivery details are required.');
    }

    const settingsSnap = await db.collection('settings').doc('marketplace').get();
    const settings = settingsSnap.exists
      ? (settingsSnap.data() as {
          defaultCommissionRate: number;
          defaultCommissionDecimal?: number;
          standardDeliveryFeeKES: number;
          expressDeliveryFeeKES: number;
          freeDeliveryThresholdKES: number;
          settlementDay?: string;
        })
      : {
          defaultCommissionRate: 7,
          defaultCommissionDecimal: 0.07,
          standardDeliveryFeeKES: 250,
          expressDeliveryFeeKES: 550,
          freeDeliveryThresholdKES: 0,
          settlementDay: 'Monday',
        };

    const categoriesSnap = await db.collection('categories').get();
    const catRates = new Map<string, number>();
    for (const d of categoriesSnap.docs) {
      const cat = d.data() as { commissionRate?: number };
      if (typeof cat.commissionRate === 'number') catRates.set(d.id, cat.commissionRate);
    }

    interface CouponDoc {
      code: string;
      discountType: 'percent' | 'fixed';
      discountValue: number;
      minSpendKES: number;
      active: boolean;
    }
    let couponDoc: CouponDoc | null = null;
    if (data.couponCode) {
      const qSnap = await db
        .collection('coupons')
        .where('code', '==', data.couponCode.trim().toUpperCase())
        .where('active', '==', true)
        .limit(1)
        .get();
      if (!qSnap.empty) {
        couponDoc = qSnap.docs[0].data() as CouponDoc;
      }
    }

    const deliveryMethod = data.deliveryMethod || 'standard';
    const paymentMethod = data.paymentMethod || 'mpesa_stk';
    const orderNumber = `ADB-${Date.now().toString().slice(-6)}`;

    const result = await db.runTransaction(async (tx) => {
      const productSnaps = await Promise.all(
        data.items!.map((item) => tx.get(db.collection('products').doc(item.productId)))
      );

      const sellerMap = new Map<
        string,
        {
          sellerId: string;
          sellerName: string;
          commissionRate: number;
          subtotalKES: number;
          deliveryFeeKES: number;
          items: Array<{
            productId: string;
            name: string;
            slug: string;
            sku: string;
            image: string;
            priceKES: number;
            quantity: number;
            selectedVariation: string;
          }>;
        }
      >();

      const stockUpdates: Array<{
        productId: string;
        productName: string;
        sellerId: string;
        previousStock: number;
        newStock: number;
        quantity: number;
        salesCount: number;
      }> = [];

      for (let i = 0; i < data.items!.length; i++) {
        const reqItem = data.items![i];
        const snap = productSnaps[i];
        if (!snap.exists) {
          throw new HttpsError('not-found', `Product ${reqItem.productId} not found.`);
        }
        const prod = snap.data() as {
          sellerId: string;
          sellerName: string;
          name: string;
          slug: string;
          sku: string;
          categoryId: string;
          priceKES: number;
          stock: number;
          salesCount?: number;
          images?: string[];
          freeDelivery?: boolean;
          status: string;
        };
        if (prod.status !== 'active') {
          throw new HttpsError('failed-precondition', `${prod.name} is no longer active.`);
        }
        const qty = Math.max(1, Math.min(99, Math.floor(reqItem.quantity)));
        if (prod.stock < qty) {
          throw new HttpsError(
            'failed-precondition',
            `Insufficient stock for ${prod.name} (Available: ${prod.stock}).`
          );
        }

        const sellerSnap = await tx.get(db.collection('sellers').doc(prod.sellerId));
        const sellerComm = sellerSnap.exists ? (sellerSnap.data()?.commissionRate as number | undefined) : undefined;
        const rate = sellerComm ?? catRates.get(prod.categoryId) ?? settings.defaultCommissionRate;

        const existingGroup = sellerMap.get(prod.sellerId);
        const lineTotal = prod.priceKES * qty;
        const itemSnap = {
          productId: snap.id,
          name: prod.name,
          slug: prod.slug,
          sku: prod.sku,
          image: prod.images?.[0] || '',
          priceKES: prod.priceKES,
          quantity: qty,
          selectedVariation: reqItem.selectedVariation || '',
        };

        if (!existingGroup) {
          sellerMap.set(prod.sellerId, {
            sellerId: prod.sellerId,
            sellerName: prod.sellerName,
            commissionRate: rate,
            subtotalKES: lineTotal,
            deliveryFeeKES: settings.standardDeliveryFeeKES,
            items: [itemSnap],
          });
        } else {
          existingGroup.items.push(itemSnap);
          existingGroup.subtotalKES += lineTotal;
        }

        stockUpdates.push({
          productId: snap.id,
          productName: prod.name,
          sellerId: prod.sellerId,
          previousStock: prod.stock,
          newStock: prod.stock - qty,
          quantity: qty,
          salesCount: (prod.salesCount ?? 0) + qty,
        });
      }

      const groups = Array.from(sellerMap.values()).map((g) => {
        let fee = 0;
        if (deliveryMethod === 'pickup') fee = 0;
        else if (deliveryMethod === 'express') fee = settings.expressDeliveryFeeKES;
        else fee = g.deliveryFeeKES;
        return { ...g, deliveryFeeKES: fee };
      });

      const subtotalKES = groups.reduce((s, g) => s + g.subtotalKES, 0);
      const deliveryFeeKES = groups.reduce((s, g) => s + g.deliveryFeeKES, 0);
      let discountKES = 0;
      if (couponDoc && subtotalKES >= couponDoc.minSpendKES) {
        discountKES =
          couponDoc.discountType === 'percent'
            ? Math.round((subtotalKES * couponDoc.discountValue) / 100)
            : Math.min(subtotalKES, couponDoc.discountValue);
      }
      const totalKES = Math.max(0, subtotalKES - discountKES + deliveryFeeKES);

      const orderRef = db.collection('orders').doc();
      const paymentRef = db.collection('payments').doc();
      const initialPaymentStatus = paymentMethod === 'mpesa_paybill' ? 'awaiting_verification' : 'pending';

      tx.set(orderRef, {
        orderNumber,
        customerId: uid,
        customerName: data.customerName!.trim(),
        customerEmail: request.auth!.token.email || '',
        customerPhone: data.customerPhone!.trim(),
        deliveryAddressText: data.deliveryAddressText!.trim(),
        deliveryCounty: data.deliveryCounty!,
        deliveryMethod,
        couponCode: couponDoc?.code || '',
        subtotalKES,
        discountKES,
        deliveryFeeKES,
        totalKES,
        paymentId: paymentRef.id,
        paymentMethod,
        paymentStatus: initialPaymentStatus,
        status: 'pending',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      for (const sUpdate of stockUpdates) {
        tx.update(db.collection('products').doc(sUpdate.productId), {
          stock: sUpdate.newStock,
          salesCount: sUpdate.salesCount,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(db.collection('inventory').doc(), {
          productId: sUpdate.productId,
          productName: sUpdate.productName,
          sellerId: sUpdate.sellerId,
          changeQty: -sUpdate.quantity,
          previousStock: sUpdate.previousStock,
          newStock: sUpdate.newStock,
          reason: 'sale',
          referenceId: orderRef.id,
          actorId: uid,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      for (const g of groups) {
        const subRef = db.collection('suborders').doc();
        const delivRef = db.collection('deliveries').doc(subRef.id);
        const commRef = db.collection('commissions').doc(subRef.id);
        const ratio = subtotalKES > 0 ? g.subtotalKES / subtotalKES : 1;
        const shareDiscount = Math.round(discountKES * ratio);
        const netSales = Math.max(0, g.subtotalKES - shareDiscount);
        const commissionKES = Math.round((netSales * g.commissionRate) / 100);
        const sellerEarningKES = Math.max(0, netSales - commissionKES);
        const trackingCode = `TRK-${orderNumber.slice(-5)}-${g.sellerId.slice(0, 4).toUpperCase()}`;

        tx.set(subRef, {
          orderId: orderRef.id,
          orderNumber,
          sellerId: g.sellerId,
          sellerName: g.sellerName,
          customerId: uid,
          customerName: data.customerName!.trim(),
          customerPhone: data.customerPhone!.trim(),
          deliveryAddressText: data.deliveryAddressText!.trim(),
          deliveryCounty: data.deliveryCounty!,
          items: g.items,
          subtotalKES: g.subtotalKES,
          discountKES: shareDiscount,
          commissionRate: g.commissionRate,
          commissionKES,
          sellerEarningKES,
          deliveryFeeKES: g.deliveryFeeKES,
          deliveryId: delivRef.id,
          fulfilmentMethod: 'adbay_courier',
          trackingCode,
          status: 'Pending',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(delivRef, {
          parentOrderId: orderRef.id,
          suborderId: subRef.id,
          orderNumber,
          sellerId: g.sellerId,
          customerId: uid,
          pickupAddress: g.sellerName,
          destinationAddress: data.deliveryAddressText!.trim(),
          customerCounty: data.deliveryCounty!,
          customerContact: data.customerPhone!.trim(),
          deliveryFeeKES: g.deliveryFeeKES,
          deliveryMethod: 'adbay_courier',
          trackingReference: trackingCode,
          status: 'Pending',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(commRef, {
          orderId: orderRef.id,
          suborderId: subRef.id,
          sellerId: g.sellerId,
          ratePercent: g.commissionRate,
          grossSalesKES: g.subtotalKES,
          netSalesKES: netSales,
          commissionAmountKES: commissionKES,
          sellerEarningKES,
          settlementDay: settings.settlementDay || 'Monday',
          status: 'held',
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      tx.set(paymentRef, {
        orderId: orderRef.id,
        userId: uid,
        method: paymentMethod,
        amountKES: totalKES,
        reference: orderNumber,
        status: initialPaymentStatus,
        gatewayVerified: false,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      tx.set(db.collection('transactions').doc(), {
        orderId: orderRef.id,
        paymentId: paymentRef.id,
        userId: uid,
        type: 'payment',
        grossAmountKES: subtotalKES,
        discountKES,
        deliveryFeeKES,
        netAmountKES: totalKES,
        currency: 'KES',
        status: 'pending',
        reference: orderNumber,
        createdAt: FieldValue.serverTimestamp(),
      });

      return { orderId: orderRef.id, orderNumber, totalKES };
    });

    return result;
  }
);

export const mpesaDarajaWebhook = onRequest(
  { region: 'europe-west1' },
  async (req, res) => {
    const webhookToken = process.env.MPESA_WEBHOOK_TOKEN;
    if (webhookToken) {
      const provided = String(req.get('x-mpesa-webhook-token') || req.query.token || '');
      const a = Buffer.from(provided);
      const b = Buffer.from(webhookToken);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(401).json({ ResultCode: 1, ResultDesc: 'Unauthorized' });
        return;
      }
    }

    const stkCallback = req.body?.Body?.stkCallback as
      | {
          CheckoutRequestID?: unknown;
          ResultCode?: unknown;
          ResultDesc?: unknown;
          CallbackMetadata?: { Item?: Array<{ Name: string; Value?: string | number }> };
        }
      | undefined;

    if (
      !stkCallback ||
      typeof stkCallback.CheckoutRequestID !== 'string' ||
      !/^[a-zA-Z0-9_-]{4,120}$/.test(stkCallback.CheckoutRequestID)
    ) {
      res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
      return;
    }

    const paySnap = await db
      .collection('payments')
      .where('checkoutRequestId', '==', stkCallback.CheckoutRequestID)
      .limit(1)
      .get();

    if (!paySnap.empty) {
      const payDoc = paySnap.docs[0];
      const payData = payDoc.data() as {
        orderId: string;
        userId: string;
        amountKES: number;
        status: string;
      };

      // Idempotency guard: ignore replay if already settled
      if (payData.status === 'paid' || payData.status === 'confirmed') {
        res.status(200).json({ ResultCode: 0, ResultDesc: 'Already processed' });
        return;
      }

      const amountItem = stkCallback.CallbackMetadata?.Item?.find(
        (i) => i.Name === 'Amount'
      )?.Value;
      const paidAmount = amountItem !== undefined ? Number(amountItem) : null;

      const receipt = stkCallback.CallbackMetadata?.Item?.find(
        (i) => i.Name === 'MpesaReceiptNumber'
      )?.Value;

      const batch = db.batch();
      if (
        stkCallback.ResultCode === 0 &&
        (paidAmount === null || (Number.isFinite(paidAmount) && paidAmount >= payData.amountKES))
      ) {
        batch.update(payDoc.ref, {
          status: 'paid',
          mpesaReceiptNumber: receipt ? String(receipt).slice(0, 40) : '',
          gatewayVerified: true,
          updatedAt: FieldValue.serverTimestamp(),
        });
        batch.update(db.collection('orders').doc(payData.orderId), {
          paymentStatus: 'paid',
          paymentRef: receipt ? String(receipt).slice(0, 40) : stkCallback.CheckoutRequestID,
          status: 'confirmed',
          updatedAt: FieldValue.serverTimestamp(),
        });
        batch.set(db.collection('transactions').doc(), {
          orderId: payData.orderId,
          paymentId: payDoc.id,
          userId: payData.userId,
          type: 'payment',
          grossAmountKES: payData.amountKES,
          netAmountKES: payData.amountKES,
          currency: 'KES',
          status: 'settled',
          reference: receipt ? String(receipt).slice(0, 40) : stkCallback.CheckoutRequestID,
          createdAt: FieldValue.serverTimestamp(),
        });
      } else {
        batch.update(payDoc.ref, {
          status: 'failed',
          gatewayVerified: false,
          updatedAt: FieldValue.serverTimestamp(),
        });
        batch.update(db.collection('orders').doc(payData.orderId), {
          paymentStatus: 'failed',
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      await batch.commit();
    }

    res.status(200).json({ ResultCode: 0, ResultDesc: 'Accepted' });
  }
);

export const verifyPaystackWebhook = onRequest(
  { region: 'europe-west1' },
  async (req, res) => {
    const secret = process.env.PAYSTACK_SECRET_KEY;
    if (!secret) {
      res.status(503).send('Gateway secret not configured');
      return;
    }

    const signature = req.get('x-paystack-signature') || '';
    const rawPayload = (req as { rawBody?: Buffer }).rawBody || Buffer.from(JSON.stringify(req.body));
    const expectedHash = crypto
      .createHmac('sha512', secret)
      .update(rawPayload)
      .digest('hex');

    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expectedHash);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).send('Invalid signature');
      return;
    }

    const event = req.body as {
      event?: string;
      data?: { reference?: unknown; amount?: unknown; currency?: unknown; status?: unknown };
    };

    if (
      event.event === 'charge.success' &&
      typeof event.data?.reference === 'string' &&
      /^[A-Za-z0-9_-]{6,120}$/.test(event.data.reference)
    ) {
      const paySnap = await db
        .collection('payments')
        .where('reference', '==', event.data.reference)
        .limit(1)
        .get();

      if (!paySnap.empty) {
        const payDoc = paySnap.docs[0];
        const payData = payDoc.data() as { orderId: string; amountKES?: number; status: string };
        const paidMinor = typeof event.data.amount === 'number' ? event.data.amount : null;
        const expectedMinor = typeof payData.amountKES === 'number' ? Math.round(payData.amountKES * 100) : null;
        const currencyOk = !event.data.currency || event.data.currency === 'KES';
        const amountOk = paidMinor === null || expectedMinor === null || paidMinor >= expectedMinor;

        if (currencyOk && amountOk && payData.status !== 'paid' && payData.status !== 'confirmed') {
          const batch = db.batch();
          batch.update(payDoc.ref, {
            status: 'paid',
            gatewayVerified: true,
            updatedAt: FieldValue.serverTimestamp(),
          });
          batch.update(db.collection('orders').doc(payData.orderId), {
            paymentStatus: 'paid',
            paymentRef: event.data.reference,
            status: 'confirmed',
            updatedAt: FieldValue.serverTimestamp(),
          });
          await batch.commit();
        }
      }
    }

    res.status(200).send('OK');
  }
);

export const onSuborderStatusUpdate = onDocumentUpdated(
  {
    document: 'suborders/{suborderId}',
    database: DATABASE_ID,
    region: 'europe-west1',
  },
  async (event) => {
    const before = event.data?.before.data() as { status?: string } | undefined;
    const after = event.data?.after.data() as
      | {
          orderId: string;
          status: string;
          sellerId: string;
          customerId: string;
          courierId?: string;
          courierName?: string;
        }
      | undefined;
    if (!before || !after || before.status === after.status) return;

    const subId = event.params.suborderId;
    const batch = db.batch();

    if (after.status === 'Delivered') {
      batch.update(db.collection('commissions').doc(subId), {
        status: 'eligible',
        updatedAt: FieldValue.serverTimestamp(),
      });
      batch.update(db.collection('deliveries').doc(subId), {
        status: 'Delivered',
        deliveryTime: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    // Check aggregate order status across sibling suborders
    const siblingsSnap = await db
      .collection('suborders')
      .where('orderId', '==', after.orderId)
      .get();
    const statuses = siblingsSnap.docs.map((d) => (d.data() as { status: string }).status);
    let parentStatus: string | null = null;
    if (statuses.every((s) => s === 'Delivered')) parentStatus = 'delivered';
    else if (statuses.every((s) => s === 'Cancelled')) parentStatus = 'cancelled';
    else if (statuses.some((s) => ['Picked Up', 'In Transit', 'Out for Delivery'].includes(s))) {
      parentStatus = 'in_transit';
    } else if (statuses.some((s) => ['Confirmed', 'Processing', 'Ready for Pickup', 'Assigned to Courier'].includes(s))) {
      parentStatus = 'processing';
    }

    if (parentStatus) {
      batch.update(db.collection('orders').doc(after.orderId), {
        status: parentStatus,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    await batch.commit();
  }
);

export const restoreStockOnCancelOrReturn = onDocumentUpdated(
  {
    document: 'suborders/{suborderId}',
    database: DATABASE_ID,
    region: 'europe-west1',
  },
  async (event) => {
    const before = event.data?.before.data() as { status?: string; stockRestored?: boolean } | undefined;
    const after = event.data?.after.data() as
      | {
          orderId: string;
          sellerId: string;
          status: string;
          stockRestored?: boolean;
          items: Array<{ productId: string; name: string; quantity: number }>;
        }
      | undefined;

    if (!before || !after) return;
    const becameCancelled =
      (after.status === 'Cancelled' || after.status === 'Returned') &&
      before.status !== 'Cancelled' &&
      before.status !== 'Returned';

    if (!becameCancelled || after.stockRestored) return;

    const subId = event.params.suborderId;
    await db.runTransaction(async (tx) => {
      const existingInv = await tx.get(
        db
          .collection('inventory')
          .where('referenceId', '==', subId)
          .where('reason', 'in', ['cancel_restore', 'return_restore'])
          .limit(1)
      );
      if (!existingInv.empty) return;

      for (const item of after.items) {
        const prodRef = db.collection('products').doc(item.productId);
        const prodSnap = await tx.get(prodRef);
        if (!prodSnap.exists) continue;
        const currStock = Number(prodSnap.data()?.stock || 0);
        const nextStock = currStock + item.quantity;
        tx.update(prodRef, { stock: nextStock, updatedAt: FieldValue.serverTimestamp() });
        tx.set(db.collection('inventory').doc(), {
          productId: item.productId,
          productName: item.name,
          sellerId: after.sellerId,
          changeQty: item.quantity,
          previousStock: currStock,
          newStock: nextStock,
          reason: after.status === 'Returned' ? 'return_restore' : 'cancel_restore',
          referenceId: subId,
          actorId: 'system',
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      tx.update(db.collection('commissions').doc(subId), {
        status: 'refunded',
        netSalesKES: 0,
        commissionAmountKES: 0,
        sellerEarningKES: 0,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });
  }
);

export const processPayoutApproval = onCall(
  { region: 'europe-west1' },
  async (request) => {
    await assertPermission(
      request.auth?.uid,
      request.auth?.token.email,
      request.auth?.token.email_verified,
      'payouts',
      'approve'
    );

    const { payoutId, decision, reference, failureReason } = request.data as {
      payoutId?: string;
      decision?: 'paid' | 'rejected' | 'failed';
      reference?: string;
      failureReason?: string;
    };

    if (!payoutId || !decision) {
      throw new HttpsError('invalid-argument', 'payoutId and decision required.');
    }

    await db.runTransaction(async (tx) => {
      const poRef = db.collection('payouts').doc(payoutId);
      const poSnap = await tx.get(poRef);
      if (!poSnap.exists) {
        throw new HttpsError('not-found', 'Payout not found.');
      }
      const po = poSnap.data() as { sellerId: string; sellerName: string; amountKES: number; status: string };
      if (po.status === 'paid') {
        throw new HttpsError('failed-precondition', 'Payout already settled.');
      }

      if (decision === 'paid') {
        const [commSnap, openRefundsSnap, priorPaidSnap] = await Promise.all([
          tx.get(
            db
              .collection('commissions')
              .where('sellerId', '==', po.sellerId)
              .where('status', '==', 'eligible')
          ),
          tx.get(
            db
              .collection('refunds')
              .where('sellerId', '==', po.sellerId)
              .where('status', 'in', ['requested', 'approved'])
          ),
          tx.get(
            db
              .collection('payouts')
              .where('sellerId', '==', po.sellerId)
              .where('status', '==', 'paid')
          ),
        ]);
        const disputedSubIds = new Set(
          openRefundsSnap.docs.map((d) => String(d.data().suborderId || ''))
        );
        const eligibleSum = commSnap.docs.reduce((s, d) => {
          const data = d.data() as { suborderId?: string; sellerEarningKES?: number };
          if (data.suborderId && disputedSubIds.has(data.suborderId)) {
            return s; // Disputed orders and outstanding refunds withheld until resolved
          }
          return s + Number(data.sellerEarningKES || 0);
        }, 0);
        const paidSum = priorPaidSnap.docs.reduce(
          (s, d) => s + Number(d.data().amountKES || 0),
          0
        );
        const available = Math.max(0, eligibleSum - paidSum);
        if (po.amountKES > available) {
          throw new HttpsError(
            'failed-precondition',
            `Requested payout (${po.amountKES}) exceeds available eligible earnings (${available}) after disputed-order holds.`
          );
        }
        tx.set(db.collection('transactions').doc(), {
          orderId: payoutId,
          sellerId: po.sellerId,
          userId: request.auth!.uid,
          type: 'payout',
          grossAmountKES: po.amountKES,
          netAmountKES: po.amountKES,
          currency: 'KES',
          status: 'settled',
          reference: reference || `MPESA-PO-${Date.now().toString().slice(-6)}`,
          createdAt: FieldValue.serverTimestamp(),
        });
      }

      tx.update(poRef, {
        status: decision,
        reference: reference || (decision === 'paid' ? `MPESA-PO-${Date.now().toString().slice(-6)}` : ''),
        failureReason: failureReason || '',
        processedBy: request.auth!.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    return { ok: true };
  }
);

export const adminSetUserRolesAndPermissions = onCall(
  { region: 'europe-west1' },
  async (request) => {
    const actor = await assertPermission(
      request.auth?.uid,
      request.auth?.token.email,
      request.auth?.token.email_verified,
      'users',
      'manage'
    );

    const { targetUid, primaryRole, roles, customPermissions, revokedPermissions, adminPermissions } =
      request.data as {
        targetUid?: string;
        primaryRole?: string;
        roles?: string[];
        customPermissions?: string[];
        revokedPermissions?: string[];
        adminPermissions?: string[];
      };

    if (!targetUid || !primaryRole) {
      throw new HttpsError('invalid-argument', 'targetUid and primaryRole required.');
    }

    const targetRef = db.collection('users').doc(targetUid);
    const targetSnap = await targetRef.get();
    if (!targetSnap.exists) {
      throw new HttpsError('not-found', 'Target user not found.');
    }
    const targetData = targetSnap.data() as { email?: string; role?: string; roles?: string[]; status?: 'active' | 'suspended' };
    const isTargetBootstrapped = targetData.email === ADMIN_EMAIL;
    const isTargetSuper = isTargetBootstrapped || targetData.role === 'super_admin' || (targetData.roles || []).includes('super_admin');
    const nextRoles = Array.isArray(roles) && roles.length > 0 ? roles : [primaryRole];

    if (isTargetBootstrapped && !nextRoles.includes('super_admin')) {
      throw new HttpsError('permission-denied', 'Cannot remove Super Admin from primary owner.');
    }
    if ((isTargetSuper || nextRoles.includes('super_admin')) && !actor.isSuperAdmin) {
      throw new HttpsError('permission-denied', 'Only a Super Admin can manage Super Admin roles.');
    }
    if (!actor.isSuperAdmin) {
      if (nextRoles.includes('admin') || primaryRole === 'admin') {
        throw new HttpsError('permission-denied', 'Only a Super Admin can assign the Administrator role.');
      }
      if (Array.isArray(customPermissions) && customPermissions.includes('*:*')) {
        throw new HttpsError('permission-denied', 'Only a Super Admin can grant wildcard permissions.');
      }
    }

    const sanitizedCustomPerms = Array.isArray(customPermissions)
      ? (actor.isSuperAdmin ? customPermissions : customPermissions.filter((p) => p !== '*:*'))
      : [];
    const sanitizedAdminPerms = Array.isArray(adminPermissions)
      ? (actor.isSuperAdmin ? adminPermissions : adminPermissions.filter((p) => p !== '*:*'))
      : [];

    const batch = db.batch();
    batch.update(targetRef, {
      role: primaryRole,
      roles: nextRoles,
      customPermissions: sanitizedCustomPerms,
      revokedPermissions: Array.isArray(revokedPermissions) ? revokedPermissions : [],
      updatedAt: FieldValue.serverTimestamp(),
    });

    const isAdminTier = nextRoles.some((r) => ADMIN_TIER_ROLES.includes(r));
    const admRef = db.collection('admins').doc(targetUid);
    if (isAdminTier) {
      batch.set(
        admRef,
        {
          uid: targetUid,
          email: targetData.email || '',
          isSuperAdmin: nextRoles.includes('super_admin'),
          role: primaryRole,
          roles: nextRoles,
          permissions: sanitizedAdminPerms,
          status: targetData.status === 'suspended' ? 'suspended' : 'active',
          grantedBy: request.auth!.uid,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      batch.delete(admRef);
    }

    batch.set(db.collection('auditLogs').doc(), {
      actorId: request.auth!.uid,
      actorEmail: request.auth!.token.email || '',
      action: 'update_user_roles',
      targetCollection: 'users',
      targetId: targetUid,
      previousValue: JSON.stringify({ role: targetData.role, roles: targetData.roles || [] }),
      newValue: JSON.stringify({ role: primaryRole, roles: nextRoles }),
      details: `Updated roles for ${targetData.email || targetUid}`,
      createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();
    await syncAuthCustomClaims(targetUid, {
      role: primaryRole,
      roles: nextRoles,
      status: targetData.status === 'suspended' ? 'suspended' : 'active',
    });
    return { ok: true };
  }
);

export const adminCreateUserAccount = onCall(
  { region: 'europe-west1' },
  async (request) => {
    const actor = await assertPermission(
      request.auth?.uid,
      request.auth?.token.email,
      request.auth?.token.email_verified,
      'users',
      'create'
    );

    const { email, password, displayName, role, roles, adminPermissions } = request.data as {
      email?: string;
      password?: string;
      displayName?: string;
      role?: string;
      roles?: string[];
      adminPermissions?: string[];
    };

    if (!email || !password || !displayName) {
      throw new HttpsError('invalid-argument', 'email, password, and displayName are required.');
    }
    const primaryRole = role || 'customer';
    const nextRoles = Array.isArray(roles) && roles.length > 0 ? roles : [primaryRole];
    if ((primaryRole === 'super_admin' || nextRoles.includes('super_admin')) && !actor.isSuperAdmin) {
      throw new HttpsError('permission-denied', 'Only Super Admin can create Super Admin accounts.');
    }
    if ((primaryRole === 'admin' || nextRoles.includes('admin')) && !actor.isSuperAdmin) {
      throw new HttpsError('permission-denied', 'Only Super Admin can create Administrator accounts.');
    }

    const userRecord = await getAuth(app).createUser({
      email: email.trim(),
      password,
      displayName: displayName.trim(),
      emailVerified: true,
    });

    const sanitizedAdminPerms = Array.isArray(adminPermissions)
      ? (actor.isSuperAdmin ? adminPermissions : adminPermissions.filter((p) => p !== '*:*'))
      : [];
    const batch = db.batch();
    batch.set(db.collection('users').doc(userRecord.uid), {
      uid: userRecord.uid,
      email: email.trim().toLowerCase(),
      displayName: displayName.trim(),
      role: primaryRole,
      roles: nextRoles,
      status: 'active',
      emailVerified: true,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (nextRoles.some((r) => ADMIN_TIER_ROLES.includes(r))) {
      batch.set(db.collection('admins').doc(userRecord.uid), {
        uid: userRecord.uid,
        email: email.trim().toLowerCase(),
        isSuperAdmin: nextRoles.includes('super_admin'),
        role: primaryRole,
        roles: nextRoles,
        permissions: sanitizedAdminPerms,
        status: 'active',
        grantedBy: request.auth!.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    batch.set(db.collection('auditLogs').doc(), {
      actorId: request.auth!.uid,
      actorEmail: request.auth!.token.email || '',
      action: 'create_user',
      targetCollection: 'users',
      targetId: userRecord.uid,
      newValue: JSON.stringify({ email: email.trim(), role: primaryRole, roles: nextRoles }),
      details: `Created user ${email.trim()} (${primaryRole})`,
      createdAt: FieldValue.serverTimestamp(),
    });

    await batch.commit();
    await syncAuthCustomClaims(userRecord.uid, {
      role: primaryRole,
      roles: nextRoles,
      status: 'active',
    });
    return { ok: true, uid: userRecord.uid };
  }
);

export const adminSetUserStatus = onCall(
  { region: 'europe-west1' },
  async (request) => {
    const actor = await assertPermission(
      request.auth?.uid,
      request.auth?.token.email,
      request.auth?.token.email_verified,
      'users',
      'edit'
    );

    const { targetUid, status } = request.data as {
      targetUid?: string;
      status?: 'active' | 'suspended';
    };
    if (!targetUid || (status !== 'active' && status !== 'suspended')) {
      throw new HttpsError('invalid-argument', 'Valid targetUid and status required.');
    }

    const userSnap = await db.collection('users').doc(targetUid).get();
    if (!userSnap.exists) {
      throw new HttpsError('not-found', 'User not found.');
    }
    const targetData = userSnap.data() as { email?: string; role?: string; roles?: string[]; status?: string };
    if (targetData.email === ADMIN_EMAIL && status === 'suspended') {
      throw new HttpsError('permission-denied', 'Primary Super Admin cannot be suspended.');
    }
    if ((targetData.role === 'super_admin' || (targetData.roles || []).includes('super_admin')) && !actor.isSuperAdmin) {
      throw new HttpsError('permission-denied', 'Only Super Admin can change status of another Super Admin.');
    }

    const batch = db.batch();
    batch.update(userSnap.ref, { status, updatedAt: FieldValue.serverTimestamp() });
    const admRef = db.collection('admins').doc(targetUid);
    const admSnap = await admRef.get();
    if (admSnap.exists) {
      batch.update(admRef, { status, updatedAt: FieldValue.serverTimestamp() });
    }
    batch.set(db.collection('auditLogs').doc(), {
      actorId: request.auth!.uid,
      actorEmail: request.auth!.token.email || '',
      action: status === 'suspended' ? 'suspend_user' : 'reactivate_user',
      targetCollection: 'users',
      targetId: targetUid,
      previousValue: targetData.status || 'active',
      newValue: status,
      details: `${status} user ${targetData.email || targetUid}`,
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    const targetRoles = Array.isArray(targetData.roles) && targetData.roles.length > 0
      ? targetData.roles
      : [targetData.role || 'customer'];
    await syncAuthCustomClaims(targetUid, {
      role: targetData.role || 'customer',
      roles: targetRoles,
      status,
    });
    return { ok: true };
  }
);

export const adminTransferStoreOwner = onCall(
  { region: 'europe-west1' },
  async (request) => {
    await assertPermission(
      request.auth?.uid,
      request.auth?.token.email,
      request.auth?.token.email_verified,
      'stores',
      'edit'
    );
    const { storeId, newOwnerId } = request.data as { storeId?: string; newOwnerId?: string };
    if (!storeId || !newOwnerId) {
      throw new HttpsError('invalid-argument', 'storeId and newOwnerId required.');
    }

    const storeRef = db.collection('stores').doc(storeId);
    const storeSnap = await storeRef.get();
    if (!storeSnap.exists) {
      throw new HttpsError('not-found', 'Store not found.');
    }
    const prevOwnerId = String(storeSnap.data()?.ownerId || '');
    const batch = db.batch();
    batch.update(storeRef, { ownerId: newOwnerId, updatedAt: FieldValue.serverTimestamp() });
    const sellerRef = db.collection('sellers').doc(storeId);
    const sellerSnap = await sellerRef.get();
    if (sellerSnap.exists) {
      batch.update(sellerRef, { ownerId: newOwnerId, updatedAt: FieldValue.serverTimestamp() });
    }
    batch.set(db.collection('auditLogs').doc(), {
      actorId: request.auth!.uid,
      actorEmail: request.auth!.token.email || '',
      action: 'transfer_store_ownership',
      targetCollection: 'stores',
      targetId: storeId,
      previousValue: prevOwnerId,
      newValue: newOwnerId,
      details: `Transferred store ${storeId} ownership from ${prevOwnerId} to ${newOwnerId}`,
      createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    return { ok: true };
  }
);
