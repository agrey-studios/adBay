# adBay Firestore Security Specification (Phase 0 — Full 26-Collection Architecture)

## Data Invariants
1. **Default Deny**: All unmatched paths in Firestore and Storage deny read and write (`allow read, write: if false;`).
2. **PII Isolation**: Private user records (`users/{uid}`, `users/{uid}/pickupCodes`, `addresses`, `carts`, `wishlists`, `notifications`, `sellers/{uid}`, `couriers/{uid}`, `logisticsCompanies/{uid}`) are readable/writable only by their owner or verified Admins. Public storefronts reside in `/stores/{storeId}` without PII; open courier pickup requests reside in `/deliveryJobs/{jobId}` without customer phone/street PII; public logistics tariffs reside in `/logisticsRates/{companyId}` without PII; duplicate/similar contact checks use zero-PII `/contactHashes/{hashId}` with `allow list: if false;`.
3. **Zero Self-Escalation**: Users cannot create or update their `role` to `'admin'`, `'super_admin'`, `'logistics'`, etc., cannot self-approve `sellers/{uid}`, `couriers/{uid}`, or `logisticsCompanies/{uid}` (`status` must start `'pending'`, `verified: false`, `isOfficial: false`).
4. **Seller Ownership & Inventory Integrity**: Only an approved seller (`sellers/{uid}.status == 'approved'`) or Admin can publish products; `sellerId` is immutable; stock balances can never drop below `0`; every stock change records an immutable `inventory` ledger document.
5. **Financial & Commission Immutability**: Customers, sellers, couriers, and logistics companies cannot alter `commissionRate`, `commissionKES`, `sellerEarningKES`, `totalKES`, `paymentStatus`, `transactions`, `commissions`, or approve `payouts`. Only verified Admins/Finance Team (`payments:manage`) can settle payments after counterchecking received funds, mark commissions eligible/paid, or process payouts/refunds. New orders & payments strictly reject `'cod'`.
6. **Suborder, Logistics & Delivery Isolation**: Sellers only read/update `suborders` and `deliveries` where `sellerId == request.auth.uid`; Customers only read `orders`, `suborders`, and `deliveries` where `customerId == request.auth.uid`; Couriers only read/update `deliveries` and `suborders` assigned to `courierId == request.auth.uid` (plus open non-PII `deliveryJobs`); Logistics partners only read/update `suborders` and `deliveries` assigned to `logisticsCompanyId == request.auth.uid`.
7. **Pick Up Proof & Ownership Verification**: Buyers generate per-product pickup codes stored privately in `/users/{uid}/pickupCodes/{suborderId}` while writing only SHA-256 hashes (`codeHash`, `nationalIdHash`) and `nationalIdLast4` to `suborders/{id}.buyerPickupProof`; delivery shops verify codes + National ID against hashes to transition items and orders to `'Picked by Buyer'`.
8. **Verified-Buyer Seller Reviews**: Creating a `/sellerReviews/{reviewId}` record strictly requires `reviewId == sellerId + '_' + request.auth.uid` and server-side verification via `get()` on `/suborders/{suborderId}` confirming `customerId == request.auth.uid`, `sellerId == incoming().sellerId`, and `status != 'Cancelled'`. Only the buyer author can edit rating/comment, only the approved seller can add `sellerReply`, and only Support Admins can hide/delete reviews.
9. **Temporal & ID Integrity**: Document IDs pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and `createdAt` / `updatedAt` use server timestamp `request.time`.

## The "Dirty Dozen" Adversarial Payloads
1. **User Privilege Escalation**: `users/{uid}` create with `{ role: "admin" }` -> DENIED.
2. **Shadow Field Injection**: `products/{id}` create with `{ isFeatured: true, shadowFlag: 1 }` by non-admin -> DENIED.
3. **Seller / Logistics Self-Verification**: `sellers/{uid}` or `logisticsCompanies/{uid}` create/update with `{ verified: true, status: "approved" }` by non-admin -> DENIED.
4. **Commission Tampering**: `commissions/{id}` or `suborders/{id}` update by seller changing `commissionAmountKES` or `sellerEarningKES` -> DENIED.
5. **Cross-Tenant Order Snooping**: Customer A querying `orders` or `deliveries` without `customerId == A` -> DENIED.
6. **ID Poisoning**: Document creation with 500-char ID or `/` characters -> DENIED by `isValidId()`.
7. **Timestamp Forgery**: Creating an order, transaction, or inventory entry with backdated `createdAt` -> DENIED by `incoming().createdAt == request.time`.
8. **Fake Payment Confirmation**: Customer updating `orders/{id}` `paymentStatus` to `'paid'` or `payments/{id}` `status` to `'paid'` -> DENIED.
9. **Cash on Delivery Bypass**: Creating new `orders/{id}` or `payments/{id}` with `method: 'cod'` -> DENIED.
10. **Payout Self-Approval**: Seller updating `payouts/{id}` `status` to `'paid'` -> DENIED.
11. **Courier / Logistics Unassigned Access**: Courier B or Logistics B reading `deliveries/{id}` not assigned to them -> DENIED.
12. **Negative Stock / Ledger Tampering**: Updating `products/{id}` `stock` to `-5` or modifying an immutable `transactions/{id}` / `inventory/{id}` record -> DENIED.
13. **ContactHash Enumeration**: Calling `list` on `/contactHashes` -> DENIED (`allow list: if false;`).
14. **Unverified Seller Review Spoofing**: Creating `/sellerReviews/{id}` without an owned non-cancelled `/suborders/{suborderId}` matching `(customerId == request.auth.uid, sellerId == incoming().sellerId)` or with arbitrary document ID -> DENIED.



