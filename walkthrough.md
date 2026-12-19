# Security Summary

**Reviewed Files**: 9 (`server.ts`, `functions/src/index.ts`, `firestore.rules`, `storage.rules`, `src/utils/security.ts`, `src/components/common/DocumentsGallery.tsx`, `src/components/common/ShareMenu.tsx`, `src/components/orders/OrderStatusTracker.tsx`, `.env.example`)
**Issues Resolved**: 8

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Open Notification Relay | `server.ts` | 914 | Any signed-in user could submit arbitrary recipient phone numbers or emails to `/api/notifications/sms` and `/api/notifications/email`. | High | Fixed | Added `assertCanDispatchNotification` requiring admin/support/approved partner role or strict ownership of the recipient email/phone. |
| Uploaded File Spoofing & Inline Execution | `server.ts`, `storage.rules` | 1033, 21 | Upload validation relied only on the client-supplied MIME header (`image/*` in Storage also allowed `image/svg+xml`), and served media without sandboxing headers. | High | Fixed | Added binary magic-byte signature verification (`matchesMagicBytes`), explicit directory confinement checks, `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, PDF attachment disposition, and strict raster MIME allowlists in `storage.rules`. |
| Unvalidated Dynamic Document & Share Links | `src/components/common/DocumentsGallery.tsx`, `src/components/common/ShareMenu.tsx` | 46, 27 | Uploaded document/photo links and share URLs were bound directly to `href`/`src` without scheme filtering. | Medium | Fixed | Created `sanitizeSafeUrl` and `sanitizeImageSrc` in `src/utils/security.ts` to allow only `http:`, `https:`, verified internal `/api/media/files/...` paths, and raster `data:image/*` thumbnails. |
| Payment Callback Amount & Timing Verification | `server.ts`, `functions/src/index.ts` | 715, 414 | M-Pesa callbacks did not verify callback `Amount` against the order total or support `MPESA_WEBHOOK_TOKEN`, and Paystack webhook comparison used plain string inequality on re-serialized JSON. | High | Fixed | Added timing-safe `MPESA_WEBHOOK_TOKEN` checks, M-Pesa callback `Amount >= amountKES` validation, Paystack `rawBody` HMAC checks with `crypto.timingSafeEqual`, and KES amount/currency checks. |
| Unbounded Rate Limiter & Endpoint Input Gaps | `server.ts` | 199 | Rate-limit map grew without eviction and sensitive routes shared a single 120 req/min limit without type checks on `callbackUrl`, `orderId`, and contact payloads. | Medium | Fixed | Added bounded eviction and a stricter 20 req/min limit on auth, payment, notification, and upload endpoints plus strict type/regex/URL validation. |
| Missing HTTP Security Headers | `server.ts` | 1115 | Express left `X-Powered-By` enabled and omitted browser hardening headers. | Medium | Fixed | Disabled `x-powered-by` and added `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`, HSTS, and production CSP (`frame-ancestors` compatible with preview). |
| Contact Hash Overwrite & Settled Payout Mutation | `firestore.rules` | 1465, 1975 | `contactHashes` updates did not verify existing ownership and `payouts` updates lacked terminal-state/amount immutability locks. | Medium | Fixed | Split `contactHashes` `create`/`update` to enforce `existing().ownerUid == request.auth.uid`, and locked `payouts` `sellerId`, `amountKES`, `createdAt`, and `paid` state unless Super Admin. |
| Unvalidated Card Checkout Callback URL | `server.ts` | 843 | `callbackUrl` passed into Paystack initialization was not restricted to `http:`/`https:`. | Low | Fixed | Enforced `isSafeHttpCallbackUrl` validation before forwarding `callback_url` to Paystack. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts`, `.env.example` | All Daraja, Paystack, Africa's Talking, and Email credentials stay in server-side `process.env` and are never exposed in client code. |
| Firebase Auth & RBAC | `server.ts`, `functions/src/index.ts`, `firestore.rules` | Protected routes verify Firebase ID tokens, email verification status, account suspension status, and role permissions on both the server and database rules. |
| Path Traversal Protection | `server.ts` | Media download and upload endpoints validate IDs with strict allowlist regexes and verify `path.resolve` starts inside the upload root with `path.sep`. |

## PoC Verification

### 1. Notification Spam Relay Prevention
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Role/Recipient Authorization |
| Impact | High |
| Affected File | `server.ts:914` |
| Test Scenario | Authenticated standard customer calls `POST /api/notifications/email` targeting another user's email (`victim@example.com`). |

#### How It Was Fixed
Added `assertCanDispatchNotification` on both `/api/notifications/sms` and `/api/notifications/email` to verify the caller holds an admin, support, or approved marketplace partner role, or matches the target recipient's verified own contact.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request enters `POST /api/notifications/email` with a verified customer token and external `to` address. | Passes `requireAuth` and input validation |
| 2 | `assertCanDispatchNotification(req, to, 'email')` checks admin/partner role and compares `req.authUser.email` with `to`. | Returns `false` |
| 3 | Route exits immediately with HTTP `403`. | **Handled Safely** |

#### Conclusion
**Fix Verified** - Standard customer accounts cannot relay SMS or email messages to third-party recipients through the server gateways.

### 2. Spoofed File Upload & Unsafe URL Blocking
#### Summary
| Field | Value |
|---|---|
| Issue Type | File Type Spoofing & Unsafe URI Scheme |
| Impact | High |
| Affected File | `server.ts:1033`, `src/utils/security.ts:11` |
| Test Scenario | Attacker submits `<script>alert(1)</script>` disguised with `mimeType: 'image/png'` to `POST /api/media/upload`, or passes `javascript:alert(1)` to `DocumentsGallery`. |

#### How It Was Fixed
Added binary signature verification (`matchesMagicBytes`) in `server.ts` and scheme validation (`sanitizeSafeUrl` / `sanitizeImageSrc`) in `src/utils/security.ts` plus sandboxed serving headers on `/api/media/files/:userId/:fileName`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Spoofed PNG upload payload is decoded to a `Buffer` in `POST /api/media/upload`. | Enters `matchesMagicBytes(buffer, 'image/png')` |
| 2 | Header bytes do not match PNG magic sequence `89 50 4E 47 0D 0A 1A 0A`. | Returns `false` and HTTP `400` |
| 3 | `javascript:alert(1)` URL passed to `sanitizeSafeUrl` fails `http:`/`https:`/media-path checks. | Returns `null`; link is never rendered |

#### Conclusion
**Fix Verified** - Disguised executable payloads and unsafe URI schemes are rejected before disk write or DOM link rendering.

### 3. Payment Callback Amount Tampering Protection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Insufficient Payment Amount Verification |
| Impact | High |
| Affected File | `server.ts:733`, `functions/src/index.ts:449` |
| Test Scenario | Forged M-Pesa callback for a `KES 15,000` pending order sends `ResultCode: 0` with `Amount: 1`. |

#### How It Was Fixed
Added optional `MPESA_WEBHOOK_TOKEN` timing-safe validation and compared callback `Amount` against the recorded order `amountKES` before confirming payment; updated Paystack webhook verification to use `rawBody`, `crypto.timingSafeEqual`, currency, and amount verification.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Callback enters `POST /api/payments/mpesa/callback` for `ws_CO_TEST_MISMATCH_999`. | Pending `KES 15,000` record loaded |
| 2 | `paidAmount` (`1`) is less than `record.amountKES` (`15000`). | Confirmation branch bypassed |
| 3 | Ledger transaction is marked `failed` (`Paid amount mismatch detected on callback`). | **Handled Safely** |

#### Conclusion
**Fix Verified** - Underpaid or mismatched payment callbacks cannot settle orders as paid.
