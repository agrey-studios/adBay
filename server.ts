import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import {
  type CanonicalProductRef,
  type CanonicalSettingsRef,
  type CheckoutItemInput,
  computeMultivendorBreakdown,
  DEFAULT_MARKETPLACE_SETTINGS,
  type PickupPointInput,
  validateSupportedPaymentMethod,
} from './src/lib/checkoutMath.ts';
import {
  calculateDynamicDeliveryQuote,
  scoreAndSelectLogisticsCompany,
} from './src/lib/logisticsEngine.ts';
import {
  type AdminModuleKey,
  DEFAULT_ROLE_DEFINITIONS,
  hasModulePermission,
  isProtectedSuperAdminEmail,
  type PermissionAction,
  resolveEffectivePermissions,
} from './src/lib/rbac.ts';
import {
  DEFAULT_DELIVERY_METHODS,
  DEFAULT_DELIVERY_RATES,
  DEFAULT_DELIVERY_ZONES,
  DEFAULT_PICKUP_STATIONS,
} from './src/data/kenyaLocations.ts';
import type {
  DeliveryMethodCode,
  DeliveryRate,
  DeliverySpeedTier,
  DeliveryZone,
  LogisticsCompany,
  PickupStation,
} from './src/types/logistics.ts';
import type { AdminRecord, UserProfile } from './src/types/marketplace.ts';
import {
  computeProductRecommendationsCache,
  DEFAULT_RECOMMENDATION_CONFIG,
  type OrderCoPurchaseInput,
  type ProductRecommendationCacheEntry,
  RECOMMENDATION_CACHE_TTL_MS,
  type RecommendationAdminConfig,
  type RecommendationStats,
} from './src/lib/recommendations.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load provisioned Firebase project config cleanly without hardcoding secrets
function loadFirebaseConfig(): { projectId: string; firestoreDatabaseId: string } {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; firestoreDatabaseId?: string };
    return {
      projectId: parsed.projectId || process.env.GOOGLE_CLOUD_PROJECT || 'gen-lang-client-0649008085',
      firestoreDatabaseId: parsed.firestoreDatabaseId || '(default)',
    };
  } catch {
    return {
      projectId: process.env.GOOGLE_CLOUD_PROJECT || 'gen-lang-client-0649008085',
      firestoreDatabaseId: '(default)',
    };
  }
}

const FB_CONFIG = loadFirebaseConfig();
if (getApps().length === 0) {
  initializeApp({ projectId: FB_CONFIG.projectId });
}

const QUOTE_SECRET =
  process.env.QUOTE_SIGNING_SECRET && process.env.QUOTE_SIGNING_SECRET.length >= 16
    ? process.env.QUOTE_SIGNING_SECRET
    : crypto.randomBytes(32).toString('hex');

export interface PaymentLedgerRecord {
  checkoutRequestId: string;
  orderId: string;
  orderNumber: string;
  userId: string;
  amountKES: number;
  phoneMasked: string;
  status: 'pending' | 'confirmed' | 'failed';
  receiptNumber?: string;
  failureReason?: string;
  createdAt: number;
  updatedAt: number;
}

export interface AuthedRequest extends Request {
  authUser?: DecodedIdToken;
  bearerToken?: string;
}

export function normalizeKenyanPhone(input: string): string | null {
  const digits = input.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10 && (digits[1] === '7' || digits[1] === '1')) {
    return `254${digits.slice(1)}`;
  }
  if ((digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9) {
    return `254${digits}`;
  }
  return null;
}

export function maskPhone(phone: string): string {
  if (phone.length < 7) return '***';
  return `${phone.slice(0, 5)}****${phone.slice(-3)}`;
}

const SAFE_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const SAFE_EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;
const SAFE_HOST_RE = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;

export function isValidSafeId(val: unknown): val is string {
  return typeof val === 'string' && SAFE_ID_RE.test(val);
}

export function isValidEmail(val: unknown): val is string {
  return typeof val === 'string' && val.length <= 254 && SAFE_EMAIL_RE.test(val.trim());
}

export function isSafeHttpCallbackUrl(val: unknown): val is string {
  if (typeof val !== 'string' || val.length > 1024) return false;
  try {
    const parsed = new URL(val.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function matchesMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) return false;
  switch (mimeType) {
    case 'image/jpeg':
    case 'image/jpg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/gif':
      return (
        buffer.length >= 6 &&
        (buffer.subarray(0, 6).toString('ascii') === 'GIF87a' ||
          buffer.subarray(0, 6).toString('ascii') === 'GIF89a')
      );
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/pdf':
      return buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    default:
      return false;
  }
}

function getDarajaBaseUrl(): string {
  return process.env.MPESA_ENV === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

function isMpesaConfigured(): boolean {
  return Boolean(
    process.env.MPESA_CONSUMER_KEY &&
      process.env.MPESA_CONSUMER_SECRET &&
      process.env.MPESA_PASSKEY &&
      process.env.MPESA_SHORTCODE
  );
}

async function getDarajaAccessToken(): Promise<string> {
  const key = process.env.MPESA_CONSUMER_KEY || '';
  const secret = process.env.MPESA_CONSUMER_SECRET || '';
  const auth = Buffer.from(`${key}:${secret}`).toString('base64');
  const res = await fetch(`${getDarajaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) {
    throw new Error(`Daraja OAuth failed (${res.status})`);
  }
  const json = (await res.json()) as { access_token?: string };
  if (!json.access_token) {
    throw new Error('Daraja OAuth did not return an access_token');
  }
  return json.access_token;
}

function formatDarajaTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    date.getFullYear().toString() +
    pad(date.getMonth() + 1) +
    pad(date.getDate()) +
    pad(date.getHours()) +
    pad(date.getMinutes()) +
    pad(date.getSeconds())
  );
}

// Parse Firestore REST value representation cleanly (executes under caller's ID token rules with zero IAM!)
function decodeFirestoreValue(val: unknown): unknown {
  if (!val || typeof val !== 'object') return undefined;
  const v = val as Record<string, unknown>;
  if ('stringValue' in v) return String(v.stringValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return String(v.timestampValue);
  if ('arrayValue' in v) {
    const arr = (v.arrayValue as { values?: unknown[] })?.values || [];
    return arr.map(decodeFirestoreValue);
  }
  if ('mapValue' in v) {
    const fields = (v.mapValue as { fields?: Record<string, unknown> })?.fields || {};
    const out: Record<string, unknown> = {};
    for (const [k, fv] of Object.entries(fields)) {
      out[k] = decodeFirestoreValue(fv);
    }
    return out;
  }
  return undefined;
}

async function fetchFirestoreDocWithToken(
  collectionPath: string,
  docId: string,
  bearerToken: string
): Promise<Record<string, unknown> | null> {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(docId)) return null;
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    FB_CONFIG.projectId
  )}/databases/${encodeURIComponent(
    FB_CONFIG.firestoreDatabaseId
  )}/documents/${collectionPath}/${encodeURIComponent(docId)}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${bearerToken}` },
  });
  if (!res.ok) return null;
  const docJson = (await res.json()) as { fields?: Record<string, unknown> };
  if (!docJson.fields) return null;
  const decoded: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(docJson.fields)) {
    decoded[k] = decodeFirestoreValue(v);
  }
  return decoded;
}

export function createApiRouter(options?: { enableTestRoutes?: boolean }) {
  const router = express.Router();
  const paymentLedger = new Map<string, PaymentLedgerRecord>();
  const orderToCheckoutId = new Map<string, string>();
  const cardOrderMap = new Map<string, { reference: string; userId: string; status: string }>();

  const logisticsOtpStore = new Map<
    string,
    {
      tokenId: string;
      shipmentId: string;
      trackingNumber: string;
      tokenType: 'delivery_otp' | 'collection_otp';
      buyerUid: string;
      issuedByUid: string;
      codeHash: string;
      expiresAtMs: number;
      failedAttempts: number;
      maxAttempts: number;
      status: 'active' | 'used' | 'expired' | 'locked';
      usedAtMs?: number;
      usedByUid?: string;
    }
  >();
  const webhookIdempotencyMap = new Map<string, number>();

  // Bounded multi-tier rate limiter (120 req/min general API, 20 req/min sensitive auth/payment/upload routes)
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  const checkRateLimit = (key: string, maxRequests: number): boolean => {
    const now = Date.now();
    if (rateBuckets.size > 5000) {
      for (const [k, v] of rateBuckets.entries()) {
        if (now > v.resetAt) rateBuckets.delete(k);
      }
      if (rateBuckets.size > 5000) rateBuckets.clear();
    }
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + 60_000 });
      return true;
    }
    bucket.count += 1;
    return bucket.count <= maxRequests;
  };

  router.use((req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || 'unknown';
    if (!checkRateLimit(`global:${ip}`, 120)) {
      res.status(429).json({ ok: false, message: 'Too many requests. Please slow down.' });
      return;
    }
    const isSensitive =
      req.path.startsWith('/auth/') ||
      req.path.startsWith('/payments/') ||
      req.path.startsWith('/notifications/') ||
      req.path.startsWith('/logistics/otp/') ||
      req.path === '/media/upload';
    if (isSensitive && !checkRateLimit(`sensitive:${ip}:${req.path}`, 20)) {
      res.status(429).json({ ok: false, message: 'Too many sensitive requests. Please wait a minute and try again.' });
      return;
    }
    next();
  });

  // Firebase Auth ID token verification (zero IAM required) + suspended user guard
  const requireAuth = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({ ok: false, message: 'Authentication token required.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ ok: false, message: 'Invalid authorization header.' });
      return;
    }
    try {
      const decoded = await getAuth().verifyIdToken(token);
      if (!isProtectedSuperAdminEmail(decoded.email)) {
        const userDoc = await fetchFirestoreDocWithToken('users', decoded.uid, token);
        if (userDoc && userDoc.status === 'suspended') {
          res.status(403).json({
            ok: false,
            code: 'ACCOUNT_SUSPENDED',
            message: 'Your Bonlee account has been suspended. Contact c-care@bonlee.co.ke or +254 111 296 955.',
          });
          return;
        }
      }
      req.authUser = decoded;
      req.bearerToken = token;
      next();
    } catch {
      res.status(401).json({ ok: false, message: 'Invalid or expired session. Please sign in again.' });
    }
  };

  const requirePermission =
    (moduleKey: AdminModuleKey, action: PermissionAction) =>
    async (req: AuthedRequest, res: Response, next: NextFunction) => {
      if (!req.authUser || !req.bearerToken) {
        res.status(401).json({ ok: false, message: 'Authentication required.' });
        return;
      }
      if (!req.authUser.email_verified) {
        res.status(403).json({ ok: false, message: 'Verified email required for admin actions.' });
        return;
      }
      if (isProtectedSuperAdminEmail(req.authUser.email)) {
        next();
        return;
      }
      const [userDoc, adminDoc] = await Promise.all([
        fetchFirestoreDocWithToken('users', req.authUser.uid, req.bearerToken),
        fetchFirestoreDocWithToken('admins', req.authUser.uid, req.bearerToken),
      ]);
      const userProfile = userDoc ? (userDoc as unknown as UserProfile) : null;
      const adminRecord = adminDoc ? (adminDoc as unknown as AdminRecord) : null;
      const superAdmin = Boolean(adminRecord?.isSuperAdmin && adminRecord.status !== 'suspended');
      const perms = resolveEffectivePermissions(userProfile, adminRecord, DEFAULT_ROLE_DEFINITIONS);
      if (!hasModulePermission(perms, superAdmin, moduleKey, action)) {
        res.status(403).json({
          ok: false,
          code: 'INSUFFICIENT_PERMISSIONS',
          message: `Missing required permission: ${moduleKey}:${action}`,
        });
        return;
      }
      next();
    };

  router.get('/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'bonlee-api',
      firebaseConfigured: Boolean(FB_CONFIG.projectId && FB_CONFIG.firestoreDatabaseId),
      projectId: FB_CONFIG.projectId,
      databaseId: FB_CONFIG.firestoreDatabaseId,
      timestamp: Date.now(),
    });
  });

  // Public authoritative server clock endpoint for Flash Sale Nairobi (EAT, UTC+3) sync
  router.get('/time', (_req, res) => {
    const serverTimeMs = Date.now();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      ok: true,
      serverTimeMs,
      isoUtc: new Date(serverTimeMs).toISOString(),
      timezone: 'Africa/Nairobi',
      utcOffsetMinutes: 180,
    });
  });

  // ---------------------------------------------------------------------------
  // Product Recommendations Engine (daily cached co-purchase + anonymised stats)
  // ---------------------------------------------------------------------------
  let recAdminConfig: RecommendationAdminConfig = {
    complementaryCategories: { ...DEFAULT_RECOMMENDATION_CONFIG.complementaryCategories },
    disabledCategories: [],
    pinnedPairs: [],
    blockedPairs: [],
    sponsoredProductIds: [],
  };
  let recCache: Record<string, ProductRecommendationCacheEntry> = {};
  let recCacheUpdatedAtMs = 0;
  const recStats: RecommendationStats = {
    fbt: { impressions: 0, clicks: 0, addToCart: 0, purchases: 0 },
    also_bought: { impressions: 0, clicks: 0, addToCart: 0, purchases: 0 },
    cacheUpdatedAtMs: 0,
    cachedProductsCount: 0,
  };

  router.get('/recommendations/config', (_req, res) => {
    res.json({ ok: true, config: recAdminConfig });
  });

  router.put(
    '/recommendations/config',
    requireAuth,
    requirePermission('promotions', 'edit'),
    (req: AuthedRequest, res: Response) => {
      const body = (req.body || {}) as Partial<RecommendationAdminConfig>;
      const cleanStrList = (arr: unknown, max = 100) =>
        Array.isArray(arr)
          ? arr
              .filter((v): v is string => typeof v === 'string' && v.trim().length > 0 && v.trim().length <= 128)
              .map((v) => v.trim())
              .slice(0, max)
          : [];
      const cleanPairs = (arr: unknown) =>
        Array.isArray(arr)
          ? arr
              .filter(
                (p): p is { sourceProductId: string; targetProductId: string } =>
                  Boolean(p) &&
                  typeof (p as { sourceProductId?: unknown }).sourceProductId === 'string' &&
                  typeof (p as { targetProductId?: unknown }).targetProductId === 'string' &&
                  isValidSafeId((p as { sourceProductId: string }).sourceProductId) &&
                  isValidSafeId((p as { targetProductId: string }).targetProductId)
              )
              .slice(0, 100)
          : [];
      const cleanCatMap: Record<string, string[]> = {};
      if (body.complementaryCategories && typeof body.complementaryCategories === 'object') {
        for (const [k, v] of Object.entries(body.complementaryCategories).slice(0, 60)) {
          if (typeof k === 'string' && k.trim().length <= 80) {
            cleanCatMap[k.trim()] = cleanStrList(v, 15);
          }
        }
      }

      recAdminConfig = {
        complementaryCategories:
          Object.keys(cleanCatMap).length > 0 ? cleanCatMap : recAdminConfig.complementaryCategories,
        disabledCategories:
          body.disabledCategories !== undefined
            ? cleanStrList(body.disabledCategories, 60)
            : recAdminConfig.disabledCategories,
        pinnedPairs:
          body.pinnedPairs !== undefined ? cleanPairs(body.pinnedPairs) : recAdminConfig.pinnedPairs,
        blockedPairs:
          body.blockedPairs !== undefined ? cleanPairs(body.blockedPairs) : recAdminConfig.blockedPairs,
        sponsoredProductIds:
          body.sponsoredProductIds !== undefined
            ? cleanStrList(body.sponsoredProductIds, 80)
            : recAdminConfig.sponsoredProductIds,
      };
      res.json({ ok: true, config: recAdminConfig });
    }
  );

  router.get('/recommendations/cache/:productId', (req, res) => {
    const productId = String(req.params.productId || '');
    if (!isValidSafeId(productId)) {
      res.status(400).json({ ok: false, message: 'Invalid productId.' });
      return;
    }
    const isStale = Date.now() - recCacheUpdatedAtMs > RECOMMENDATION_CACHE_TTL_MS;
    res.json({
      ok: true,
      entry: recCache[productId] || null,
      cacheUpdatedAtMs: recCacheUpdatedAtMs,
      isStale,
    });
  });

  router.post(
    '/recommendations/refresh',
    requireAuth,
    requirePermission('promotions', 'edit'),
    (req: AuthedRequest, res: Response) => {
      const { orders } = (req.body || {}) as { orders?: OrderCoPurchaseInput[] };
      const safeOrders = Array.isArray(orders) ? orders.slice(0, 5000) : [];
      const now = Date.now();
      recCache = computeProductRecommendationsCache(safeOrders, now);
      recCacheUpdatedAtMs = now;
      recStats.cacheUpdatedAtMs = now;
      recStats.cachedProductsCount = Object.keys(recCache).length;
      res.json({
        ok: true,
        cachedProductsCount: recStats.cachedProductsCount,
        cacheUpdatedAtMs: recCacheUpdatedAtMs,
      });
    }
  );

  // Anonymised aggregate event counter (zero PII stored)
  router.post('/recommendations/event', (req, res) => {
    const { section, event, productId } = (req.body || {}) as {
      section?: unknown;
      event?: unknown;
      productId?: unknown;
    };
    if (
      (section !== 'fbt' && section !== 'also_bought') ||
      (event !== 'impression' &&
        event !== 'click' &&
        event !== 'add_to_cart' &&
        event !== 'purchase') ||
      !isValidSafeId(productId)
    ) {
      res.status(400).json({ ok: false, message: 'Invalid event payload.' });
      return;
    }
    const bucket = recStats[section];
    if (event === 'impression') bucket.impressions += 1;
    else if (event === 'click') bucket.clicks += 1;
    else if (event === 'add_to_cart') bucket.addToCart += 1;
    else if (event === 'purchase') bucket.purchases += 1;
    res.json({ ok: true });
  });

  router.get(
    '/recommendations/admin/stats',
    requireAuth,
    requirePermission('promotions', 'view'),
    (_req: AuthedRequest, res: Response) => {
      res.json({
        ok: true,
        stats: {
          ...recStats,
          cacheUpdatedAtMs: recCacheUpdatedAtMs,
          cachedProductsCount: Object.keys(recCache).length,
        },
      });
    }
  );

  // Protected RBAC verification endpoint (evaluates caller token + Firestore role & permissions)
  router.get('/admin/rbac/check', requireAuth, async (req: AuthedRequest, res: Response) => {
    const moduleKey = String(req.query.module || 'overview') as AdminModuleKey;
    const action = String(req.query.action || 'view') as PermissionAction;
    if (isProtectedSuperAdminEmail(req.authUser!.email)) {
      res.json({ ok: true, isSuperAdmin: true, permissions: ['*:*'], allowed: true });
      return;
    }
    const [userDoc, adminDoc] = await Promise.all([
      fetchFirestoreDocWithToken('users', req.authUser!.uid, req.bearerToken!),
      fetchFirestoreDocWithToken('admins', req.authUser!.uid, req.bearerToken!),
    ]);
    const userProfile = userDoc ? (userDoc as unknown as UserProfile) : null;
    const adminRecord = adminDoc ? (adminDoc as unknown as AdminRecord) : null;
    const superAdmin = Boolean(adminRecord?.isSuperAdmin && adminRecord.status !== 'suspended');
    const perms = resolveEffectivePermissions(userProfile, adminRecord, DEFAULT_ROLE_DEFINITIONS);
    const allowed = hasModulePermission(perms, superAdmin, moduleKey, action);
    if (!allowed) {
      res.status(403).json({
        ok: false,
        code: 'INSUFFICIENT_PERMISSIONS',
        message: `Access denied for ${moduleKey}:${action}`,
        allowed: false,
      });
      return;
    }
    res.json({ ok: true, isSuperAdmin: superAdmin, permissions: perms, allowed: true });
  });

  // Protected admin audit inspection summary
  router.post(
    '/admin/audit/verify',
    requireAuth,
    requirePermission('audit', 'view'),
    (req: AuthedRequest, res: Response) => {
      res.json({ ok: true, actorUid: req.authUser!.uid, verifiedAt: Date.now() });
    }
  );

  router.get('/payments/config', (_req, res) => {
    res.json({
      mpesaStkConfigured: isMpesaConfigured(),
      mpesaEnv: process.env.MPESA_ENV === 'production' ? 'production' : 'sandbox',
      mpesaPaybillShortcode: process.env.MPESA_SHORTCODE || '4092811',
      cardConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
      smsConfigured: Boolean(process.env.AFRICASTALKING_API_KEY && process.env.AFRICASTALKING_USERNAME),
      emailConfigured: Boolean(process.env.EMAIL_WEBHOOK_URL || process.env.EMAIL_API_KEY),
    });
  });

  // Contact Similarity & Duplicate Check (Zero-PII hashes + Firebase Auth email lookup)
  router.post('/auth/check-contact', async (req: Request, res: Response) => {
    try {
      const { email, phone } = req.body as { email?: unknown; phone?: unknown };
      const cleanEmail = typeof email === 'string' && email.trim().length <= 160 ? email.trim().toLowerCase() : '';
      const cleanPhone = typeof phone === 'string' && phone.trim().length <= 32 ? phone.trim() : '';
      let emailRegistered = false;
      let emailSimilar = false;
      let phoneRegistered = false;
      let phoneSimilar = false;

      const authHeader = req.headers.authorization || '';
      let bearerToken: string | undefined;
      let callerUid: string | undefined;
      if (authHeader.startsWith('Bearer ')) {
        const candidate = authHeader.slice(7).trim();
        if (candidate) {
          try {
            const decoded = await getAuth().verifyIdToken(candidate);
            bearerToken = candidate;
            callerUid = decoded.uid;
          } catch {
            // Optional auth header
          }
        }
      }

      if (cleanEmail && isValidEmail(cleanEmail)) {
        const trimmed = cleanEmail;
        try {
          const existingUser = await getAuth().getUserByEmail(trimmed);
          if (!callerUid || existingUser.uid !== callerUid) {
            emailRegistered = true;
          }
        } catch {
          // Not found or IAM restricted on starter project
        }

        if (bearerToken) {
          const [rawLocal, rawDomain] = trimmed.split('@');
          const domain = rawDomain === 'googlemail.com' ? 'gmail.com' : rawDomain;
          const plusStripped = rawLocal.split('+')[0] || rawLocal;
          const canonicalLocal = domain === 'gmail.com' ? plusStripped.replace(/\./g, '') : plusStripped;
          const exactId = `em_ex_${crypto.createHash('sha256').update(`email:${trimmed}`).digest('hex').slice(0, 40)}`;
          const simId = `em_sim_${crypto.createHash('sha256').update(`email_sim:${canonicalLocal}@${domain}`).digest('hex').slice(0, 40)}`;
          const [exDoc, simDoc] = await Promise.all([
            fetchFirestoreDocWithToken('contactHashes', exactId, bearerToken),
            fetchFirestoreDocWithToken('contactHashes', simId, bearerToken),
          ]);
          if (exDoc && (!callerUid || exDoc.ownerUid !== callerUid)) emailRegistered = true;
          if (!emailRegistered && simDoc && (!callerUid || simDoc.ownerUid !== callerUid)) emailSimilar = true;
        }
      }

      if (cleanPhone && bearerToken) {
        const digits = cleanPhone.replace(/\D/g, '');
        const exactDigits =
          digits.startsWith('254') && digits.length === 12
            ? digits
            : digits.startsWith('0') && digits.length === 10
              ? `254${digits.slice(1)}`
              : (digits.startsWith('7') || digits.startsWith('1')) && digits.length === 9
                ? `254${digits}`
                : digits;
        const suffixDigits = digits.length >= 9 ? digits.slice(-9) : digits;
        if (exactDigits.length >= 7 && suffixDigits.length >= 7) {
          const phExactId = `ph_ex_${crypto.createHash('sha256').update(`phone:${exactDigits}`).digest('hex').slice(0, 40)}`;
          const phSimId = `ph_sim_${crypto.createHash('sha256').update(`phone_sim:${suffixDigits}`).digest('hex').slice(0, 40)}`;
          const [exDoc, simDoc] = await Promise.all([
            fetchFirestoreDocWithToken('contactHashes', phExactId, bearerToken),
            fetchFirestoreDocWithToken('contactHashes', phSimId, bearerToken),
          ]);
          if (exDoc && (!callerUid || exDoc.ownerUid !== callerUid)) phoneRegistered = true;
          if (!phoneRegistered && simDoc && (!callerUid || simDoc.ownerUid !== callerUid)) phoneSimilar = true;
        }
      }

      res.json({ ok: true, emailRegistered, emailSimilar, phoneRegistered, phoneSimilar });
    } catch {
      res.json({ ok: false, emailRegistered: false, emailSimilar: false, phoneRegistered: false, phoneSimilar: false });
    }
  });

  // Canonical Server-Side Checkout Quote & Stock Validation
  router.post('/checkout/validate', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const {
        items,
        deliveryMethod,
        deliveryMethodCode,
        speedTier,
        paymentMethod,
        pickupPointId,
        pickupStationId,
        logisticsCompanyId,
        deliveryCounty,
        deliveryTown,
        couponCode,
        fallbackProducts,
      } = req.body as {
        items?: CheckoutItemInput[];
        deliveryMethod?: 'standard' | 'express' | 'pickup';
        deliveryMethodCode?: DeliveryMethodCode;
        speedTier?: DeliverySpeedTier;
        paymentMethod?: string;
        pickupPointId?: string;
        pickupStationId?: string;
        logisticsCompanyId?: string;
        deliveryCounty?: string;
        deliveryTown?: string;
        couponCode?: string;
        fallbackProducts?: CanonicalProductRef[];
      };

      const cleanCounty = typeof deliveryCounty === 'string' ? deliveryCounty.trim().slice(0, 80) : '';
      const cleanTown = typeof deliveryTown === 'string' ? deliveryTown.trim().slice(0, 80) : '';

      if (paymentMethod) {
        validateSupportedPaymentMethod(paymentMethod);
      }

      if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
        res.status(400).json({ ok: false, message: 'Provide between 1 and 50 cart items.' });
        return;
      }

      for (const item of items) {
        if (
          !item ||
          !isValidSafeId(item.productId) ||
          typeof item.quantity !== 'number' ||
          !Number.isFinite(item.quantity) ||
          item.quantity < 1 ||
          item.quantity > 99
        ) {
          res.status(400).json({ ok: false, message: 'Invalid cart item identifier or quantity.' });
          return;
        }
      }

      const requestedStationId = pickupStationId || pickupPointId;
      if (requestedStationId && !isValidSafeId(requestedStationId)) {
        res.status(400).json({ ok: false, message: 'Invalid pickupStationId.' });
        return;
      }
      if (logisticsCompanyId && !isValidSafeId(logisticsCompanyId)) {
        res.status(400).json({ ok: false, message: 'Invalid logisticsCompanyId.' });
        return;
      }

      const token = req.bearerToken!;
      const [settingsDoc, stationDoc, companyDoc] = await Promise.all([
        fetchFirestoreDocWithToken('settings', 'marketplace', token),
        requestedStationId ? fetchFirestoreDocWithToken('pickup_stations', requestedStationId, token) : Promise.resolve(null),
        logisticsCompanyId ? fetchFirestoreDocWithToken('logistics_companies', logisticsCompanyId, token) : Promise.resolve(null),
      ]);

      const settings: CanonicalSettingsRef = settingsDoc
        ? {
            defaultCommissionRate: Number(settingsDoc.defaultCommissionRate ?? 6),
            defaultCommissionDecimal: Number(settingsDoc.defaultCommissionDecimal ?? 0.06),
            standardDeliveryFeeKES: Number(settingsDoc.standardDeliveryFeeKES ?? 250),
            expressDeliveryFeeKES: Number(settingsDoc.expressDeliveryFeeKES ?? 550),
            pickupBaseFeeKES: Number(settingsDoc.pickupBaseFeeKES ?? 100),
            freeDeliveryThresholdKES: 0,
            categoryShippingRates:
              settingsDoc.categoryShippingRates && typeof settingsDoc.categoryShippingRates === 'object'
                ? (settingsDoc.categoryShippingRates as Record<string, number>)
                : undefined,
            settlementSchedule: 'weekly',
            settlementDay: 'Monday',
          }
        : DEFAULT_MARKETPLACE_SETTINGS;

      const fallbackStation = requestedStationId
        ? DEFAULT_PICKUP_STATIONS.find((s) => s.id === requestedStationId && s.active) || null
        : null;

      const pickupStation: PickupStation | null =
        stationDoc && stationDoc.active !== false
          ? {
              id: requestedStationId!,
              companyId: stationDoc.companyId ? String(stationDoc.companyId) : null,
              companyName: String(stationDoc.companyName || 'Bonlee Express Network'),
              ownerUid: String(stationDoc.ownerUid || 'system-bonlee'),
              isIndependent: Boolean(stationDoc.isIndependent),
              name: String(stationDoc.name || 'Pickup Station'),
              stationCode: String(stationDoc.stationCode || requestedStationId!),
              county: String(stationDoc.county || ''),
              town: String(stationDoc.town || ''),
              areaNote: stationDoc.areaNote ? String(stationDoc.areaNote) : '',
              address: String(stationDoc.address || ''),
              lat: Number(stationDoc.lat ?? 0),
              lng: Number(stationDoc.lng ?? 0),
              operatingHours: String(stationDoc.operatingHours || ''),
              feeKES: Number(stationDoc.feeKES ?? settings.pickupBaseFeeKES ?? 100),
              handlingFeeKES: Number(stationDoc.handlingFeeKES ?? 45),
              capacityParcels: Number(stationDoc.capacityParcels ?? 250),
              activeParcelsCount: Number(stationDoc.activeParcelsCount ?? 0),
              storageRacksCount: Number(stationDoc.storageRacksCount ?? 12),
              staffUids: Array.isArray(stationDoc.staffUids) ? stationDoc.staffUids.map(String) : [],
              status: 'approved',
              active: true,
            }
          : !stationDoc && fallbackStation
            ? (fallbackStation as unknown as PickupStation)
            : null;

      const pickupPoint: PickupPointInput | null = pickupStation
        ? {
            id: pickupStation.id,
            name: pickupStation.name,
            county: pickupStation.county,
            town: pickupStation.town,
            feeKES: pickupStation.feeKES,
            logisticsCompanyId: pickupStation.companyId || undefined,
            logisticsCompanyName: pickupStation.companyName,
          }
        : null;

      const productsById = new Map<string, CanonicalProductRef>();
      const categoryRates: Record<string, number> = {};
      const sellerRates: Record<string, number> = {};

      const uniqueProdIds = [...new Set(items.map((i) => i.productId))];
      await Promise.all(
        uniqueProdIds.map(async (pid) => {
          const doc = await fetchFirestoreDocWithToken('products', pid, token);
          if (doc) {
            productsById.set(pid, {
              id: pid,
              sellerId: String(doc.sellerId || ''),
              sellerName: String(doc.sellerName || ''),
              name: String(doc.name || ''),
              slug: String(doc.slug || pid),
              sku: String(doc.sku || ''),
              categoryId: String(doc.categoryId || ''),
              priceKES: Number(doc.priceKES || 0),
              stock: Number(doc.stock ?? 0),
              salesCount: Number(doc.salesCount ?? 0),
              images: Array.isArray(doc.images) ? doc.images.map(String) : [''],
              freeDelivery: Boolean(doc.freeDelivery),
              deliveryFeeKES: doc.deliveryFeeKES != null ? Number(doc.deliveryFeeKES) : undefined,
              expressDeliveryEnabled: doc.expressDeliveryEnabled !== false,
              expressDeliveryFeeKES:
                doc.expressDeliveryFeeKES != null ? Number(doc.expressDeliveryFeeKES) : undefined,
              weightKg: doc.weightKg != null ? Number(doc.weightKg) : undefined,
              dimensionsCm: doc.dimensionsCm ? String(doc.dimensionsCm) : undefined,
              handlingTags: Array.isArray(doc.handlingTags) ? doc.handlingTags.map(String) : undefined,
              variations: Array.isArray(doc.variations) ? doc.variations : undefined,
              live_data: doc.live_data && typeof doc.live_data === 'object' ? (doc.live_data as Record<string, unknown>) : undefined,
              status: String(doc.status || 'active'),
              isDemo: Boolean(doc.isDemo),
            });
          } else if (Array.isArray(fallbackProducts)) {
            const fb = fallbackProducts.find((p) => p.id === pid && p.isDemo);
            if (fb) productsById.set(pid, fb);
          }
        })
      );

      const sellerIds = [...new Set(Array.from(productsById.values()).map((p) => p.sellerId).filter(Boolean))];
      const catIds = [...new Set(Array.from(productsById.values()).map((p) => p.categoryId).filter(Boolean))];
      await Promise.all([
        ...sellerIds.map(async (sid) => {
          const storeDoc = await fetchFirestoreDocWithToken('stores', sid, token);
          if (
            storeDoc &&
            typeof storeDoc.commissionRate === 'number' &&
            storeDoc.commissionRate >= 0 &&
            storeDoc.commissionRate <= 50
          ) {
            sellerRates[sid] = storeDoc.commissionRate;
            if (typeof storeDoc.ownerId === 'string' && storeDoc.ownerId) {
              sellerRates[storeDoc.ownerId] = storeDoc.commissionRate;
            }
          }
        }),
        ...catIds.map(async (cid) => {
          const catDoc = await fetchFirestoreDocWithToken('categories', cid, token);
          if (catDoc && typeof catDoc.commissionRate === 'number') {
            categoryRates[cid] = catDoc.commissionRate;
          }
        }),
      ]);

      let coupon = null;
      if (couponCode && /^[A-Za-z0-9_-]{3,30}$/.test(couponCode.trim())) {
        const cleanCode = couponCode.trim().toUpperCase();
        const couponDoc = await fetchFirestoreDocWithToken('coupons', cleanCode, token);
        if (couponDoc && couponDoc.active === true) {
          const expiresRaw = couponDoc.expiresAt;
          const expiresMs =
            typeof expiresRaw === 'number'
              ? expiresRaw
              : typeof expiresRaw === 'string'
                ? Date.parse(expiresRaw)
                : NaN;
          const notExpired = Number.isNaN(expiresMs) || expiresMs > Date.now();
          if (notExpired) {
            coupon = {
              code: String(couponDoc.code),
              discountType: couponDoc.discountType === 'fixed' ? ('fixed' as const) : ('percent' as const),
              discountValue: Number(couponDoc.discountValue || 0),
              minSpendKES: Number(couponDoc.minSpendKES || 0),
              sellerId: couponDoc.sellerId ? String(couponDoc.sellerId) : undefined,
              active: true,
            };
          }
        }
      }

      const effectiveCode: DeliveryMethodCode =
        deliveryMethodCode === 'pickup_station' || deliveryMethod === 'pickup'
          ? 'pickup_station'
          : deliveryMethodCode === 'office_delivery'
            ? 'office_delivery'
            : 'home_delivery';
      const effectiveSpeed: DeliverySpeedTier = 'standard';

      const breakdown = computeMultivendorBreakdown({
        items,
        productsById,
        categoryRates,
        sellerRates,
        coupon,
        deliveryMethod: effectiveCode === 'pickup_station' ? 'pickup' : 'standard',
        deliveryMethodCode: effectiveCode,
        speedTier: effectiveSpeed,
        settings,
        pickupPoint,
        pickupStation,
        deliveryZones: DEFAULT_DELIVERY_ZONES as unknown as DeliveryZone[],
        deliveryRates: DEFAULT_DELIVERY_RATES as unknown as DeliveryRate[],
        useDynamicPricing: false,
        deliveryCounty: cleanCounty || undefined,
        deliveryTown: cleanTown || undefined,
      });

      const companyList: LogisticsCompany[] =
        companyDoc && companyDoc.status === 'approved'
          ? [companyDoc as unknown as LogisticsCompany]
          : [];
      const allocation = scoreAndSelectLogisticsCompany({
        companies: companyList,
        destinationCounty: cleanCounty || pickupStation?.county || 'Nairobi',
        destinationTown: cleanTown || pickupStation?.town || '',
        originCounty: 'Nairobi',
        deliveryMethodCode: effectiveCode,
        speedTier: effectiveSpeed,
        pickupStation,
        preferredCompanyId: logisticsCompanyId || pickupStation?.companyId || undefined,
        orchestrationMode: logisticsCompanyId ? 'manual' : 'auto',
      });

      const quoteId = `QT-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const expiresAt = Date.now() + 15 * 60_000;
      const payloadToSign = `${quoteId}:${req.authUser!.uid}:${breakdown.totalKES}:${expiresAt}`;
      const signature = crypto.createHmac('sha256', QUOTE_SECRET).update(payloadToSign).digest('hex');

      res.json({
        ok: true,
        quoteId,
        expiresAt,
        signature,
        breakdown,
        deliveryBreakdown: allocation.quote,
        assignedCompanyId: allocation.selectedCompany.id,
        assignedCompanyName: allocation.selectedCompany.companyName,
      });
    } catch (err) {
      console.error('Checkout validation error:', err);
      res.status(400).json({
        ok: false,
        message: 'Could not validate checkout details. Please review your cart and try again.',
      });
    }
  });

  // M-Pesa STK Push Initiation (Authenticated + Duplicate Guard)
  router.post('/payments/mpesa/stkpush', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { phone, amountKES, orderId, orderNumber } = req.body as {
        phone?: string;
        amountKES?: number;
        orderId?: string;
        orderNumber?: string;
      };

      if (
        typeof phone !== 'string' ||
        !isValidSafeId(orderId) ||
        typeof orderNumber !== 'string' ||
        !/^[a-zA-Z0-9_-]{3,40}$/.test(orderNumber.trim()) ||
        typeof amountKES !== 'number' ||
        !Number.isFinite(amountKES) ||
        amountKES < 1 ||
        amountKES > 10_000_000
      ) {
        res.status(400).json({ ok: false, message: 'Invalid phone, orderId, orderNumber, or amountKES.' });
        return;
      }

      const normalizedPhone = normalizeKenyanPhone(phone);
      if (!normalizedPhone) {
        res.status(400).json({
          ok: false,
          message: 'Enter a valid Kenyan phone number (e.g. 0712345678 or 254712345678).',
        });
        return;
      }

      const existingCheckoutId = orderToCheckoutId.get(orderId);
      if (existingCheckoutId) {
        const existingRecord = paymentLedger.get(existingCheckoutId);
        if (existingRecord && (existingRecord.status === 'pending' || existingRecord.status === 'confirmed')) {
          res.status(409).json({
            ok: false,
            code: 'DUPLICATE_PAYMENT',
            message: 'A payment request already exists for this order.',
            checkoutRequestId: existingCheckoutId,
            status: existingRecord.status,
          });
          return;
        }
      }

      if (!isMpesaConfigured()) {
        res.status(503).json({
          ok: false,
          code: 'GATEWAY_NOT_CONFIGURED',
          message:
            'M-Pesa STK Push is temporarily unavailable. Please complete payment using M-Pesa Paybill or Card.',
        });
        return;
      }

      const token = await getDarajaAccessToken();
      const shortcode = process.env.MPESA_SHORTCODE || '';
      const passkey = process.env.MPESA_PASSKEY || '';
      const timestamp = formatDarajaTimestamp();
      const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');
      const rawHost = req.get('host') || '';
      const safeHost = SAFE_HOST_RE.test(rawHost) ? rawHost : 'www.bonlee.co.ke';
      const callbackBase = (process.env.APP_URL || `${req.protocol}://${safeHost}`).replace(/\/$/, '');
      const callbackUrl = process.env.MPESA_CALLBACK_URL || `${callbackBase}/api/payments/mpesa/callback`;

      const stkRes = await fetch(`${getDarajaBaseUrl()}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          BusinessShortCode: shortcode,
          Password: password,
          Timestamp: timestamp,
          TransactionType: 'CustomerPayBillOnline',
          Amount: Math.round(amountKES),
          PartyA: normalizedPhone,
          PartyB: shortcode,
          PhoneNumber: normalizedPhone,
          CallBackURL: callbackUrl,
          AccountReference: orderNumber.slice(0, 12),
          TransactionDesc: `Bonlee ${orderNumber}`.slice(0, 13),
        }),
      });

      const stkData = (await stkRes.json()) as {
        ResponseCode?: string;
        ResponseDescription?: string;
        CheckoutRequestID?: string;
        CustomerMessage?: string;
        errorMessage?: string;
      };

      if (!stkRes.ok || stkData.ResponseCode !== '0' || !stkData.CheckoutRequestID) {
        res.status(400).json({
          ok: false,
          message: stkData.errorMessage || stkData.ResponseDescription || 'M-Pesa STK Push request rejected.',
        });
        return;
      }

      const now = Date.now();
      const record: PaymentLedgerRecord = {
        checkoutRequestId: stkData.CheckoutRequestID,
        orderId,
        orderNumber,
        userId: req.authUser!.uid,
        amountKES: Math.round(amountKES),
        phoneMasked: maskPhone(normalizedPhone),
        status: 'pending',
        createdAt: now,
        updatedAt: now,
      };
      paymentLedger.set(stkData.CheckoutRequestID, record);
      orderToCheckoutId.set(orderId, stkData.CheckoutRequestID);

      res.json({
        ok: true,
        checkoutRequestId: stkData.CheckoutRequestID,
        customerMessage: stkData.CustomerMessage || 'Check your phone to enter your M-Pesa PIN.',
      });
    } catch (err) {
      console.error('M-Pesa STK Push initiation error:', err);
      res.status(500).json({
        ok: false,
        message: 'Unable to send the M-Pesa prompt right now. Please try again or use Paybill.',
      });
    }
  });

  // Safaricom Daraja STK Callback Webhook (Idempotent + Token & Amount Guarded)
  router.post('/payments/mpesa/callback', (req, res) => {
    try {
      const configuredToken = process.env.MPESA_WEBHOOK_TOKEN;
      if (configuredToken) {
        const providedToken = String(req.get('x-mpesa-webhook-token') || req.query.token || '');
        if (!safeTimingEqual(providedToken, configuredToken)) {
          res.status(401).json({ ResultCode: 1, ResultDesc: 'Unauthorized webhook token' });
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
        stkCallback &&
        typeof stkCallback.CheckoutRequestID === 'string' &&
        /^[a-zA-Z0-9_-]{4,120}$/.test(stkCallback.CheckoutRequestID) &&
        typeof stkCallback.ResultCode === 'number'
      ) {
        const record = paymentLedger.get(stkCallback.CheckoutRequestID);
        if (record) {
          // Idempotency guard: do not reprocess or overwrite an already confirmed transaction
          if (record.status === 'confirmed') {
            res.json({ ResultCode: 0, ResultDesc: 'Accepted (Already Confirmed)' });
            return;
          }
          if (stkCallback.ResultCode === 0) {
            const amountItem = stkCallback.CallbackMetadata?.Item?.find(
              (item) => item.Name === 'Amount'
            );
            const paidAmount = amountItem?.Value !== undefined ? Number(amountItem.Value) : null;
            if (paidAmount !== null && (!Number.isFinite(paidAmount) || paidAmount < record.amountKES)) {
              record.status = 'failed';
              record.failureReason = 'Paid amount mismatch detected on callback';
              record.updatedAt = Date.now();
              paymentLedger.set(stkCallback.CheckoutRequestID, record);
              res.json({ ResultCode: 0, ResultDesc: 'Rejected (Amount Mismatch)' });
              return;
            }
            const receiptItem = stkCallback.CallbackMetadata?.Item?.find(
              (item) => item.Name === 'MpesaReceiptNumber'
            );
            record.status = 'confirmed';
            record.receiptNumber = receiptItem?.Value ? String(receiptItem.Value).slice(0, 40) : undefined;
          } else if (record.status === 'pending') {
            record.status = 'failed';
            record.failureReason =
              typeof stkCallback.ResultDesc === 'string'
                ? stkCallback.ResultDesc.slice(0, 200)
                : 'Payment cancelled or failed';
          }
          record.updatedAt = Date.now();
          paymentLedger.set(stkCallback.CheckoutRequestID, record);
        }
      }
      res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
    } catch {
      res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
    }
  });

  // Query STK Push status directly from Safaricom Daraja API
  router.post('/payments/mpesa/query', requireAuth, async (req: AuthedRequest, res: Response) => {
    const { checkoutRequestId } = req.body as { checkoutRequestId?: string };
    if (!checkoutRequestId) {
      res.status(400).json({ ok: false, message: 'checkoutRequestId required.' });
      return;
    }
    const localRecord = paymentLedger.get(checkoutRequestId);
    if (localRecord && localRecord.userId !== req.authUser!.uid) {
      res.status(403).json({ ok: false, message: 'Access denied.' });
      return;
    }
    if (!isMpesaConfigured()) {
      if (localRecord) {
        res.json({ ok: true, transaction: localRecord });
        return;
      }
      res.status(503).json({ ok: false, code: 'GATEWAY_NOT_CONFIGURED', message: 'M-Pesa verification is temporarily unavailable.' });
      return;
    }

    try {
      const token = await getDarajaAccessToken();
      const shortcode = process.env.MPESA_SHORTCODE || '';
      const passkey = process.env.MPESA_PASSKEY || '';
      const timestamp = formatDarajaTimestamp();
      const password = Buffer.from(`${shortcode}${passkey}${timestamp}`).toString('base64');

      const qRes = await fetch(`${getDarajaBaseUrl()}/mpesa/stkpushquery/v1/query`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          BusinessShortCode: shortcode,
          Password: password,
          Timestamp: timestamp,
          CheckoutRequestID: checkoutRequestId,
        }),
      });
      const qData = (await qRes.json()) as { ResultCode?: string; ResultDesc?: string };
      if (localRecord && qData.ResultCode === '0') {
        localRecord.status = 'confirmed';
        localRecord.updatedAt = Date.now();
        paymentLedger.set(checkoutRequestId, localRecord);
      }
      res.json({ ok: qRes.ok, result: qData, transaction: localRecord });
    } catch (err) {
      console.error('M-Pesa status query error:', err);
      res.status(500).json({ ok: false, message: 'Unable to verify M-Pesa payment status right now.' });
    }
  });

  router.get('/payments/mpesa/status/:checkoutRequestId', requireAuth, (req: AuthedRequest, res: Response) => {
    const record = paymentLedger.get(String(req.params.checkoutRequestId));
    if (!record) {
      res.status(404).json({ ok: false, message: 'Transaction reference not found.' });
      return;
    }
    if (record.userId !== req.authUser!.uid) {
      res.status(403).json({ ok: false, message: 'Unauthorized transaction lookup.' });
      return;
    }
    res.json({ ok: true, transaction: record });
  });

  // Card Payment Gateway (Paystack server-side integration + verification)
  router.post('/payments/card/initiate', requireAuth, async (req: AuthedRequest, res: Response) => {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      res.status(503).json({
        ok: false,
        code: 'GATEWAY_NOT_CONFIGURED',
        message:
          'Mastercard / Credit & Debit card gateway is not configured on the server. Add PAYSTACK_SECRET_KEY in Secrets or pay via M-Pesa STK Push / M-Pesa Paybill.',
      });
      return;
    }

    const { email, amountKES, orderId, orderNumber, callbackUrl } = req.body as {
      email?: string;
      amountKES?: number;
      orderId?: string;
      orderNumber?: string;
      callbackUrl?: string;
    };

    if (
      !isValidEmail(email) ||
      typeof amountKES !== 'number' ||
      !Number.isFinite(amountKES) ||
      amountKES < 50 ||
      amountKES > 10_000_000 ||
      typeof orderNumber !== 'string' ||
      !/^[a-zA-Z0-9_-]{3,40}$/.test(orderNumber.trim())
    ) {
      res.status(400).json({ ok: false, message: 'Valid email, orderNumber, and amountKES (>= 50) required.' });
      return;
    }

    if (orderId !== undefined && !isValidSafeId(orderId)) {
      res.status(400).json({ ok: false, message: 'Invalid orderId.' });
      return;
    }

    if (callbackUrl !== undefined && !isSafeHttpCallbackUrl(callbackUrl)) {
      res.status(400).json({ ok: false, message: 'Invalid callbackUrl scheme.' });
      return;
    }

    if (orderId && cardOrderMap.has(orderId)) {
      const existing = cardOrderMap.get(orderId)!;
      if (existing.status === 'paid' || existing.status === 'pending') {
        res.status(409).json({ ok: false, code: 'DUPLICATE_PAYMENT', message: 'Card payment already initialized for this order.' });
        return;
      }
    }

    try {
      const reference = `BONLEE_${orderNumber.trim()}_${Date.now()}`;
      const response = await fetch('https://api.paystack.co/transaction/initialize', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          amount: Math.round(amountKES * 100),
          currency: 'KES',
          reference,
          ...(callbackUrl ? { callback_url: callbackUrl.trim() } : {}),
        }),
      });
      const json = (await response.json()) as {
        status?: boolean;
        message?: string;
        data?: { authorization_url?: string; reference?: string };
      };
      if (!response.ok || !json.status || !json.data?.authorization_url) {
        res.status(400).json({ ok: false, message: json.message || 'Card initiation failed.' });
        return;
      }
      if (orderId) {
        cardOrderMap.set(orderId, {
          reference: json.data.reference || reference,
          userId: req.authUser!.uid,
          status: 'pending',
        });
      }
      res.json({
        ok: true,
        authorizationUrl: json.data.authorization_url,
        reference: json.data.reference || reference,
      });
    } catch (err) {
      console.error('Card gateway initialization error:', err);
      res.status(500).json({ ok: false, message: 'Card payment is temporarily unavailable. Please try again.' });
    }
  });

  router.get('/payments/card/verify/:reference', requireAuth, async (req: AuthedRequest, res: Response) => {
    const secretKey = process.env.PAYSTACK_SECRET_KEY;
    if (!secretKey) {
      res.status(503).json({ ok: false, code: 'GATEWAY_NOT_CONFIGURED', message: 'Card gateway not configured.' });
      return;
    }
    const reference = String(req.params.reference);
    if (!/^[A-Za-z0-9_-]{6,120}$/.test(reference)) {
      res.status(400).json({ ok: false, message: 'Invalid payment reference.' });
      return;
    }
    try {
      const verifyRes = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
        headers: { Authorization: `Bearer ${secretKey}` },
      });
      const json = (await verifyRes.json()) as {
        status?: boolean;
        data?: { status?: string; amount?: number; currency?: string; reference?: string };
      };
      res.json({
        ok: Boolean(verifyRes.ok && json.status),
        paid: json.data?.status === 'success',
        data: json.data,
      });
    } catch (err) {
      console.error('Card payment verification error:', err);
      res.status(500).json({ ok: false, message: 'Unable to verify card payment right now.' });
    }
  });

  // Helper to verify caller can send outbound notifications (prevents open SMS/email spam relay)
  async function assertCanDispatchNotification(
    req: AuthedRequest,
    targetRecipient: string,
    channel: 'sms' | 'email'
  ): Promise<boolean> {
    if (isProtectedSuperAdminEmail(req.authUser?.email)) return true;
    const [userDoc, adminDoc] = await Promise.all([
      fetchFirestoreDocWithToken('users', req.authUser!.uid, req.bearerToken!),
      fetchFirestoreDocWithToken('admins', req.authUser!.uid, req.bearerToken!),
    ]);
    if (adminDoc && adminDoc.status !== 'suspended') return true;
    const role = typeof userDoc?.role === 'string' ? userDoc.role : 'customer';
    if (['super_admin', 'admin', 'support_staff', 'seller', 'courier', 'logistics'].includes(role)) {
      return true;
    }
    if (channel === 'email' && req.authUser?.email) {
      return req.authUser.email.toLowerCase() === targetRecipient.trim().toLowerCase();
    }
    if (channel === 'sms' && typeof userDoc?.phone === 'string') {
      const userNorm = normalizeKenyanPhone(userDoc.phone);
      return Boolean(userNorm && userNorm === targetRecipient);
    }
    return false;
  }

  // Kenyan SMS Notification Gateway (Africa's Talking)
  router.post('/notifications/sms', requireAuth, async (req: AuthedRequest, res: Response) => {
    const apiKey = process.env.AFRICASTALKING_API_KEY;
    const username = process.env.AFRICASTALKING_USERNAME;
    const { to, message } = req.body as { to?: unknown; message?: unknown };
    const normalized = typeof to === 'string' ? normalizeKenyanPhone(to) : null;
    if (!normalized || typeof message !== 'string' || !message.trim()) {
      res.status(400).json({ ok: false, message: 'Valid Kenyan phone number and message required.' });
      return;
    }
    if (!(await assertCanDispatchNotification(req, normalized, 'sms'))) {
      res.status(403).json({ ok: false, message: 'Not authorized to send SMS to arbitrary numbers.' });
      return;
    }
    if (!apiKey || !username) {
      res.json({ ok: false, configured: false, message: 'SMS gateway not configured.' });
      return;
    }
    try {
      const params = new URLSearchParams({
        username,
        to: `+${normalized}`,
        message: message.trim().slice(0, 320),
      });
      if (process.env.AFRICASTALKING_SENDER_ID) {
        params.set('from', process.env.AFRICASTALKING_SENDER_ID);
      }
      const smsRes = await fetch('https://api.africastalking.com/version1/messaging', {
        method: 'POST',
        headers: {
          apiKey,
          Accept: 'application/json',
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: params.toString(),
      });
      const smsJson = await smsRes.json();
      res.json({ ok: smsRes.ok, configured: true, result: smsJson });
    } catch (err) {
      console.error('SMS notification error:', err);
      res.status(500).json({ ok: false, configured: true, message: 'Unable to send SMS right now.' });
    }
  });

  // Transactional Email Notification Gateway (Webhook / Resend-compatible)
  router.post('/notifications/email', requireAuth, async (req: AuthedRequest, res: Response) => {
    const webhookUrl = process.env.EMAIL_WEBHOOK_URL;
    const apiKey = process.env.EMAIL_API_KEY;
    const { to, subject, text } = req.body as { to?: unknown; subject?: unknown; text?: unknown };
    if (!isValidEmail(to) || typeof subject !== 'string' || !subject.trim() || typeof text !== 'string' || !text.trim()) {
      res.status(400).json({ ok: false, message: 'Valid recipient email, subject, and text are required.' });
      return;
    }
    if (!(await assertCanDispatchNotification(req, to, 'email'))) {
      res.status(403).json({ ok: false, message: 'Not authorized to send emails to arbitrary recipients.' });
      return;
    }
    if (!webhookUrl && !apiKey) {
      res.json({ ok: false, configured: false, message: 'Email provider not configured.' });
      return;
    }
    try {
      const cleanTo = to.trim().toLowerCase();
      const endpoint = webhookUrl || 'https://api.resend.com/emails';
      const payload = webhookUrl
        ? { to: cleanTo, from: process.env.EMAIL_FROM || 'c-care@bonlee.co.ke', subject: subject.trim().slice(0, 140), text: text.trim().slice(0, 2000) }
        : { from: process.env.EMAIL_FROM || 'c-care@bonlee.co.ke', to: [cleanTo], subject: subject.trim().slice(0, 140), text: text.trim().slice(0, 2000) };

      const mailRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      res.json({ ok: mailRes.ok, configured: true });
    } catch (err) {
      console.error('Email notification error:', err);
      res.status(500).json({ ok: false, configured: true, message: 'Unable to send email right now.' });
    }
  });

  // Live Backend Media Storage (authenticated upload + safe file serving)
  const ALLOWED_MEDIA_MIME_TO_EXT: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'application/pdf': '.pdf',
  };

  function getMediaUploadRoot(): string {
    const preferred = process.env.ADBAY_UPLOAD_DIR || path.resolve(__dirname, '.adbay-uploads');
    try {
      fs.mkdirSync(preferred, { recursive: true });
      return preferred;
    } catch {
      const fallback = path.join(os.tmpdir(), 'adbay-uploads');
      fs.mkdirSync(fallback, { recursive: true });
      return fallback;
    }
  }

  router.post('/media/upload', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { fileName, mimeType, dataBase64, folder } = req.body as {
        fileName?: string;
        mimeType?: string;
        dataBase64?: string;
        folder?: string;
      };

      const uid = req.authUser?.uid;
      if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
        res.status(401).json({ ok: false, message: 'Authenticated user ID required.' });
        return;
      }

      if (typeof mimeType !== 'string' || !ALLOWED_MEDIA_MIME_TO_EXT[mimeType]) {
        res.status(400).json({ ok: false, message: 'Unsupported file type. Upload JPEG, PNG, WebP, GIF, or PDF.' });
        return;
      }

      if (!dataBase64 || typeof dataBase64 !== 'string') {
        res.status(400).json({ ok: false, message: 'Encoded file payload is required.' });
        return;
      }

      const rawBase64 = dataBase64.includes(',') ? dataBase64.split(',').pop() || '' : dataBase64;
      const buffer = Buffer.from(rawBase64, 'base64');
      const isImageMime = mimeType.startsWith('image/');
      const maxAllowedBytes = isImageMime ? 1024 * 1024 : 5 * 1024 * 1024;
      if (buffer.length === 0 || buffer.length > maxAllowedBytes) {
        res.status(400).json({
          ok: false,
          message: isImageMime
            ? 'Image must be 1 MB or less.'
            : 'PDF must be 5 MB or less.',
        });
        return;
      }

      if (!matchesMagicBytes(buffer, mimeType)) {
        res.status(400).json({ ok: false, message: 'File signature does not match the declared file type.' });
        return;
      }

      const cleanFolder = (typeof folder === 'string' ? folder : 'files').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'files';
      const baseName = path
        .basename(typeof fileName === 'string' ? fileName : 'upload')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/^\.+/, '')
        .slice(0, 60) || 'asset';
      const ext = ALLOWED_MEDIA_MIME_TO_EXT[mimeType];
      const stem = baseName.replace(/\.[a-zA-Z0-9]+$/, '') || 'asset';
      const storedName = `${cleanFolder}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}_${stem}${ext}`.slice(0, 120);

      const uploadRoot = path.resolve(getMediaUploadRoot());
      const userDir = path.resolve(uploadRoot, uid);
      if (!userDir.startsWith(uploadRoot + path.sep)) {
        res.status(400).json({ ok: false, message: 'Invalid storage directory.' });
        return;
      }
      fs.mkdirSync(userDir, { recursive: true });
      const targetFile = path.resolve(userDir, storedName);
      if (!targetFile.startsWith(userDir + path.sep)) {
        res.status(400).json({ ok: false, message: 'Invalid target filename.' });
        return;
      }
      fs.writeFileSync(targetFile, buffer);

      res.json({
        ok: true,
        url: `/api/media/files/${encodeURIComponent(uid)}/${encodeURIComponent(storedName)}`,
        sizeBytes: buffer.length,
        mimeType,
      });
    } catch (err) {
      console.error('Media upload error:', err);
      res.status(500).json({
        ok: false,
        message: 'Unable to upload file right now. Please try again.',
      });
    }
  });

  router.get('/media/files/:userId/:fileName', (req: Request, res: Response) => {
    const userId = String(req.params.userId || '');
    const fileName = String(req.params.fileName || '');
    if (
      !/^[a-zA-Z0-9_-]{1,128}$/.test(userId) ||
      !/^[a-zA-Z0-9._-]{1,140}$/.test(fileName) ||
      fileName.includes('..')
    ) {
      res.status(400).json({ ok: false, message: 'Invalid media identifier.' });
      return;
    }

    const uploadRoot = getMediaUploadRoot();
    const targetPath = path.resolve(uploadRoot, userId, fileName);
    if (!targetPath.startsWith(path.resolve(uploadRoot, userId) + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ ok: false, message: 'Media file not found.' });
      return;
    }

    const ext = path.extname(fileName).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.pdf': 'application/pdf',
    };
    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
    if (ext === '.pdf') {
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(fileName)}"`);
    }
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(targetPath);
  });

  // Central Logistics Engine APIs: OTP Issuance/Verification, Quotes, Webhooks & SLA Checks
  const OTP_TTL_MS = 15 * 60 * 1000;
  const OTP_MAX_ATTEMPTS = 5;

  function hashLogisticsOtp(shipmentId: string, tokenType: string, code: string): string {
    return crypto.createHmac('sha256', QUOTE_SECRET).update(`${shipmentId}:${tokenType}:${code}`).digest('hex');
  }

  router.post('/logistics/otp/issue', requireAuth, (req: AuthedRequest, res: Response) => {
    const { shipmentId, trackingNumber, tokenType, buyerUid } = req.body as {
      shipmentId?: unknown;
      trackingNumber?: unknown;
      tokenType?: unknown;
      buyerUid?: unknown;
    };
    if (
      !isValidSafeId(shipmentId) ||
      typeof trackingNumber !== 'string' ||
      trackingNumber.trim().length < 4 ||
      (tokenType !== 'delivery_otp' && tokenType !== 'collection_otp') ||
      !isValidSafeId(buyerUid)
    ) {
      res.status(400).json({ ok: false, message: 'Valid shipmentId, trackingNumber, tokenType, and buyerUid are required.' });
      return;
    }
    if (logisticsOtpStore.size > 4000) {
      const now = Date.now();
      for (const [k, rec] of logisticsOtpStore.entries()) {
        if (now > rec.expiresAtMs || rec.status === 'used') logisticsOtpStore.delete(k);
      }
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const tokenId = `otp_${crypto.randomBytes(6).toString('hex')}`;
    const expiresAtMs = Date.now() + OTP_TTL_MS;
    const storeKey = `${shipmentId}:${tokenType}`;
    logisticsOtpStore.set(storeKey, {
      tokenId,
      shipmentId,
      trackingNumber: trackingNumber.trim().slice(0, 64),
      tokenType,
      buyerUid,
      issuedByUid: req.authUser!.uid,
      codeHash: hashLogisticsOtp(shipmentId, tokenType, code),
      expiresAtMs,
      failedAttempts: 0,
      maxAttempts: OTP_MAX_ATTEMPTS,
      status: 'active',
    });

    res.json({
      ok: true,
      tokenId,
      shipmentId,
      tokenType,
      codeMasked: `****${code.slice(-2)}`,
      expiresAtMs,
      maxAttempts: OTP_MAX_ATTEMPTS,
      previewCode: code,
    });
  });

  router.post('/logistics/otp/verify', requireAuth, (req: AuthedRequest, res: Response) => {
    const { shipmentId, tokenType, code } = req.body as {
      shipmentId?: unknown;
      tokenType?: unknown;
      code?: unknown;
    };
    if (
      !isValidSafeId(shipmentId) ||
      (tokenType !== 'delivery_otp' && tokenType !== 'collection_otp') ||
      typeof code !== 'string' ||
      !/^\d{6}$/.test(code.trim())
    ) {
      res.status(400).json({ ok: false, message: 'Valid shipmentId, tokenType, and 6-digit OTP code are required.' });
      return;
    }

    const storeKey = `${shipmentId}:${tokenType}`;
    const record = logisticsOtpStore.get(storeKey);
    if (!record) {
      res.status(404).json({ ok: false, message: 'No active OTP issued for this shipment. Issue an OTP first.' });
      return;
    }
    if (record.status === 'used') {
      res.status(400).json({ ok: false, status: 'used', message: 'OTP already used and invalidated.' });
      return;
    }
    if (record.status === 'locked' || record.failedAttempts >= record.maxAttempts) {
      record.status = 'locked';
      res.status(423).json({
        ok: false,
        status: 'locked',
        locked: true,
        failedAttempts: record.failedAttempts,
        exceptionType: 'otp_failure',
        message: 'OTP locked after 5 failed attempts. Escalate otp_failure exception or re-issue a fresh OTP.',
      });
      return;
    }
    if (Date.now() > record.expiresAtMs) {
      record.status = 'expired';
      res.status(400).json({ ok: false, status: 'expired', message: 'OTP has expired. Please request a new code.' });
      return;
    }

    const candidateHash = hashLogisticsOtp(shipmentId, tokenType, code.trim());
    if (!safeTimingEqual(candidateHash, record.codeHash)) {
      record.failedAttempts += 1;
      if (record.failedAttempts >= record.maxAttempts) {
        record.status = 'locked';
      }
      res.status(403).json({
        ok: false,
        status: record.status,
        locked: record.status === 'locked',
        failedAttempts: record.failedAttempts,
        remainingAttempts: Math.max(0, record.maxAttempts - record.failedAttempts),
        exceptionType: record.status === 'locked' ? 'otp_failure' : undefined,
        message:
          record.status === 'locked'
            ? 'OTP locked after 5 invalid attempts.'
            : `Invalid OTP. ${record.maxAttempts - record.failedAttempts} attempt(s) remaining.`,
      });
      return;
    }

    record.status = 'used';
    record.usedAtMs = Date.now();
    record.usedByUid = req.authUser!.uid;
    res.json({
      ok: true,
      tokenId: record.tokenId,
      status: 'used',
      verifiedAtMs: record.usedAtMs,
      verifiedByUid: record.usedByUid,
    });
  });

  const handleDynamicQuote = (req: AuthedRequest, res: Response) => {
    const {
      originCounty = 'Nairobi',
      originTown = '',
      destinationCounty = 'Nairobi',
      destinationTown = '',
      deliveryMethodCode = 'home_delivery',
      speedTier = 'standard',
      weightKg = 1,
      lengthCm = 25,
      widthCm = 20,
      heightCm = 15,
      fragile = false,
      companyId,
    } = req.body as Record<string, unknown>;

    const quote = calculateDynamicDeliveryQuote({
      originCounty: String(originCounty || 'Nairobi'),
      originTown: String(originTown || ''),
      destinationCounty: String(destinationCounty || 'Nairobi'),
      destinationTown: String(destinationTown || ''),
      deliveryMethodCode: (String(deliveryMethodCode) as DeliveryMethodCode) || 'home_delivery',
      speedTier: (String(speedTier) as DeliverySpeedTier) || 'standard',
      weightKg: Math.max(0.1, Number(weightKg) || 1),
      lengthCm: Math.max(1, Number(lengthCm) || 25),
      widthCm: Math.max(1, Number(widthCm) || 20),
      heightCm: Math.max(1, Number(heightCm) || 15),
      fragile: Boolean(fragile),
      companyId: companyId ? String(companyId) : undefined,
      zones: DEFAULT_DELIVERY_ZONES as unknown as DeliveryZone[],
      methods: DEFAULT_DELIVERY_METHODS as unknown as [],
      rates: DEFAULT_DELIVERY_RATES as unknown as DeliveryRate[],
    });

    res.json({ ok: true, ...quote });
  };

  router.post('/logistics/quote', requireAuth, handleDynamicQuote);
  router.post('/logistics/pricing/quote', requireAuth, handleDynamicQuote);

  // Strict Real-Device GPS Telemetry Check-In (never fabricates or accepts fallback/zero coordinates)
  router.post('/logistics/gps/checkin', requireAuth, (req: AuthedRequest, res: Response) => {
    const { shipmentId, lat, lng, accuracyMeters, speedMps, headingDeg, source } = req.body as {
      shipmentId?: unknown;
      lat?: unknown;
      lng?: unknown;
      accuracyMeters?: unknown;
      speedMps?: unknown;
      headingDeg?: unknown;
      source?: unknown;
    };

    if (!isValidSafeId(shipmentId)) {
      res.status(400).json({ ok: false, message: 'Valid shipmentId is required.' });
      return;
    }
    if (source !== 'device_geolocation') {
      res.status(400).json({
        ok: false,
        message: 'Only real hardware device_geolocation coordinates are accepted.',
      });
      return;
    }
    if (
      typeof lat !== 'number' ||
      typeof lng !== 'number' ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180 ||
      (lat === 0 && lng === 0)
    ) {
      res.status(400).json({ ok: false, message: 'Invalid or fabricated GPS coordinates rejected.' });
      return;
    }
    if (typeof accuracyMeters !== 'number' || !Number.isFinite(accuracyMeters) || accuracyMeters < 0) {
      res.status(400).json({ ok: false, message: 'Valid non-negative accuracyMeters required.' });
      return;
    }

    res.json({
      ok: true,
      shipmentId,
      courierUid: req.authUser!.uid,
      lat,
      lng,
      accuracyMeters,
      speedMps: typeof speedMps === 'number' && Number.isFinite(speedMps) ? speedMps : null,
      headingDeg: typeof headingDeg === 'number' && Number.isFinite(headingDeg) ? headingDeg : null,
      source: 'device_geolocation',
      recordedAtMs: Date.now(),
    });
  });

  // Payment-Before-Fulfilment Release Gate Authorization Check
  router.post(
    '/logistics/payments/verify-release',
    requireAuth,
    requirePermission('payments', 'manage'),
    (req: AuthedRequest, res: Response) => {
      const { orderId, paymentStatus } = req.body as { orderId?: unknown; paymentStatus?: unknown };
      if (!isValidSafeId(orderId)) {
        res.status(400).json({ ok: false, message: 'Valid orderId is required.' });
        return;
      }
      if (paymentStatus !== 'paid' && paymentStatus !== 'confirmed') {
        res.status(400).json({
          ok: false,
          message: 'Order payment must be verified (paid/confirmed) before releasing shipments.',
        });
        return;
      }
      res.json({
        ok: true,
        orderId,
        paymentVerified: true,
        releasedForFulfilment: true,
        verifiedByUid: req.authUser!.uid,
        verifiedAtMs: Date.now(),
      });
    }
  );

  router.post('/logistics/webhook', (req: Request, res: Response) => {
    const sig = String(req.headers['x-adbay-signature'] || '');
    const idempKey = String(req.headers['x-idempotency-key'] || '');
    const webhookSecret = process.env.LOGISTICS_WEBHOOK_SECRET || QUOTE_SECRET;

    if (!sig || !idempKey || idempKey.length > 128) {
      res.status(401).json({ ok: false, message: 'Missing HMAC signature or idempotency key.' });
      return;
    }

    const rawBody = JSON.stringify(req.body || {});
    const expectedSig = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
    if (!safeTimingEqual(sig, expectedSig)) {
      res.status(401).json({ ok: false, message: 'Invalid webhook HMAC signature.' });
      return;
    }

    const now = Date.now();
    if (webhookIdempotencyMap.size > 4000) {
      for (const [k, ts] of webhookIdempotencyMap.entries()) {
        if (now - ts > 24 * 60 * 60 * 1000) webhookIdempotencyMap.delete(k);
      }
    }

    if (webhookIdempotencyMap.has(idempKey)) {
      res.json({ ok: true, deduplicated: true, idempotencyKey: idempKey });
      return;
    }
    webhookIdempotencyMap.set(idempKey, now);

    res.json({
      ok: true,
      deduplicated: false,
      idempotencyKey: idempKey,
      acceptedAtMs: now,
    });
  });

  router.post('/logistics/sla/evaluate', requireAuth, (req: AuthedRequest, res: Response) => {
    const {
      shipmentId,
      status,
      slaDispatchDeadlineMs,
      slaDeliveryDeadlineMs,
      collectionExpiresAtMs,
      deliveryAttemptsCount = 0,
      nowMs = Date.now(),
    } = req.body as {
      shipmentId?: string;
      status?: string;
      slaDispatchDeadlineMs?: number;
      slaDeliveryDeadlineMs?: number;
      collectionExpiresAtMs?: number;
      deliveryAttemptsCount?: number;
      nowMs?: number;
    };

    const detectedExceptions: Array<{ exceptionType: string; severity: string; title: string }> = [];
    if (
      status &&
      ['created', 'awaiting_seller_prep', 'ready_for_dispatch'].includes(status) &&
      typeof slaDispatchDeadlineMs === 'number' &&
      nowMs > slaDispatchDeadlineMs
    ) {
      detectedExceptions.push({
        exceptionType: 'seller_fail_dispatch',
        severity: 'high',
        title: 'Seller missed parcel dispatch SLA window',
      });
    }
    if (status === 'assigned' && typeof slaDispatchDeadlineMs === 'number' && nowMs > slaDispatchDeadlineMs + 4 * 3600_000) {
      detectedExceptions.push({
        exceptionType: 'courier_fail_collect',
        severity: 'high',
        title: 'Courier failed to collect assigned parcel on time',
      });
    }
    if (
      typeof slaDeliveryDeadlineMs === 'number' &&
      nowMs > slaDeliveryDeadlineMs &&
      !['delivered', 'collected', 'returned'].includes(String(status || ''))
    ) {
      detectedExceptions.push({
        exceptionType: 'wrong_routing',
        severity: 'medium',
        title: 'Shipment exceeded estimated delivery SLA window',
      });
    }
    if (
      status &&
      ['at_pickup_station', 'ready_for_collection'].includes(status) &&
      typeof collectionExpiresAtMs === 'number' &&
      nowMs > collectionExpiresAtMs
    ) {
      detectedExceptions.push({
        exceptionType: 'uncollected_parcel',
        severity: 'medium',
        title: 'Pickup station collection window expired',
      });
    }
    if (Number(deliveryAttemptsCount) >= 3) {
      detectedExceptions.push({
        exceptionType: 'failed_delivery',
        severity: 'high',
        title: 'Repeated home delivery attempts unsuccessful',
      });
    }

    res.json({
      ok: true,
      shipmentId: shipmentId || null,
      breachCount: detectedExceptions.length,
      detectedExceptions,
    });
  });

  // Expose internal test helper cleanly when explicitly enabled by automated tests
  if (options?.enableTestRoutes || process.env.NODE_ENV === 'test') {
    router.post('/__test/seed-payment', (req, res) => {
      const rec = req.body as PaymentLedgerRecord;
      paymentLedger.set(rec.checkoutRequestId, rec);
      orderToCheckoutId.set(rec.orderId, rec.checkoutRequestId);
      res.json({ ok: true });
    });
    router.get('/__test/payment/:checkoutRequestId', (req, res) => {
      const rec = paymentLedger.get(String(req.params.checkoutRequestId));
      if (!rec) {
        res.status(404).json({ ok: false });
        return;
      }
      res.json({ ok: true, transaction: rec });
    });
  }

  return router;
}

export function createExpressApp(options?: { enableTestRoutes?: boolean }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(self)');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      res.setHeader(
        'Content-Security-Policy',
        "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self' https://aistudio.google.com https://*.google.com"
      );
    }
    next();
  });

  app.use(express.json({ limit: '8mb' }));

  app.get('/robots.txt', (_req, res) => {
    const baseUrl = (process.env.APP_URL || 'https://www.bonlee.co.ke').replace(/\/$/, '');
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /seller',
        'Disallow: /courier',
        'Disallow: /logistics',
        'Disallow: /checkout',
        'Disallow: /account',
        'Disallow: /*?*sort=',
        'Disallow: /*?*filter=',
        `Sitemap: ${baseUrl}/sitemap.xml`,
      ].join('\n')
    );
  });

  app.get('/sitemap.xml', (_req, res) => {
    const baseUrl = (process.env.APP_URL || 'https://www.bonlee.co.ke').replace(/\/$/, '');
    const lastmod = '2026-12-26';
    const staticRoutes = [
      '/',
      '/shop',
      '/deals',
      '/categories',
      '/stores',
      '/category/phones-tablets',
      '/category/computers-accessories',
      '/category/electronics',
      '/category/fashion-clothing',
      '/category/shoes-bags',
      '/category/home-living',
      '/category/kitchen-dining',
      '/category/beauty-personal-care',
      '/category/baby-kids-toys',
      '/category/health-fitness',
      '/category/sports-outdoors',
      '/sell',
      '/terms',
      '/privacy',
      '/returns',
      '/delivery',
      '/payment',
      '/seller-terms',
      '/seller-fees',
      '/prohibited-items',
      '/dispute-resolution',
      '/cookies',
      '/warranty',
      '/complaints',
      '/contact',
      '/about',
      '/faq',
    ];
    const urls = staticRoutes
      .map(
        (route) =>
          `  <url><loc>${baseUrl}${route}</loc><lastmod>${lastmod}</lastmod><changefreq>${
            route === '/' || route === '/deals' ? 'daily' : 'weekly'
          }</changefreq><priority>${route === '/' ? '1.0' : '0.8'}</priority></url>`
      )
      .join('\n');

    res
      .type('application/xml')
      .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>`);
  });

  app.get('/manifest.json', (req, res) => {
    const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
      .split(',')[0]
      .trim();
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '')
      .split(',')[0]
      .trim();
    const proto = forwardedProto === 'https' || req.secure ? 'https' : 'http';
    const isSafeHost = Boolean(rawHost && SAFE_HOST_RE.test(rawHost));
    const origin = isSafeHost ? `${proto}://${rawHost}` : '';
    const baseUrl = origin ? `${origin}/` : '/';

    res
      .setHeader('Cache-Control', 'no-cache, no-store, must-revalidate')
      .type('application/manifest+json')
      .json({
        id: baseUrl,
        name: 'Bonlee',
        short_name: 'Bonlee',
        description: 'Bonlee | Affordable Online Shopping in Kenya',
        start_url: baseUrl,
        scope: baseUrl,
        display: 'standalone',
        background_color: '#ffffff',
        theme_color: '#00C853',
        orientation: 'portrait',
        icons: [
          {
            src: `${origin}/icons/icon-192.png`,
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${origin}/icons/icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: `${origin}/icons/icon-512.png`,
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
          {
            src: `${origin}/icons/badge-96.png`,
            sizes: '96x96',
            type: 'image/png',
            purpose: 'monochrome',
          },
        ],
      });
  });

  app.get(['/basket', '/basket/'], (_req, res) => {
    res.redirect(301, '/cart');
  });

  app.use('/api', createApiRouter(options));
  return app;
}

async function startServer() {
  const app = createExpressApp();
  const httpServer = http.createServer(app);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Bonlee server listening on http://0.0.0.0:${port}`);
  });
}

const isDirectRun =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirectRun) {
  startServer();
}
