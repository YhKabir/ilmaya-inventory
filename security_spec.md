# ILMAYA Inventory — Security Specification

## 1. Data Invariants
1. **Verified Identity**: All authenticated writes require `request.auth != null && request.auth.token.email_verified == true`.
2. **Owner Authority**: Only verified Owner emails (`yhkabir420@gmail.com`, `myahyabd20@gmail.com`) or an active `/users/{uid}` document with `role == 'Owner'` can manage roles, permissions, invites, product deletion, or business settings.
3. **No Self-Elevation**: When a user creates their own `/users/{uid}` profile on first login, `role` MUST be `'Seller'`, `active` MUST be `true`, and `permissions` MUST be `['sales']` (or match an existing Owner-created `/invites/{inviteId}` record via server-side lookup? No — rules verify `'Seller'` on self-create; Owner assigns elevated roles directly via update, or Owner explicitly applies invite!).
4. **Module-Scoped Access**: Non-Owner staff access is gated by their active `/users/{uid}` profile's `permissions` list.
5. **PII Isolation**: `/users/{uid}` (emails) can only be read by that user or an Owner; `/suppliers` (phone/address) only by staff with `suppliers`, `purchases`, `dashboard`, or `reports` access.
6. **Public Catalog Separation**: `/catalogProducts/{productId}` exposes ONLY storefront fields (`name`, `category`, `sellingPrice`, `inStock`, `colors`, `sizes`, `image`, `active`) — zero cost or PII.
7. **Strict Keys & Sizes**: Every entity enforces `hasAll` + `hasOnly`, string `.size()` limits, bounded list sizes, numeric bounds, valid doc IDs (`^[a-zA-Z0-9_\-]+$`), and server timestamps (`request.time`).
8. **Immutable Ownership & Timestamps**: `createdBy` and `createdAt` cannot be modified on update.

## 2. Dirty Dozen Attack Payloads
1. **Self-assign Owner**: `POST /users/{uid}` with `{ role: "Owner", permissions: ["*"] }` → `PERMISSION_DENIED`.
2. **Self-promote to Manager**: `PATCH /users/{uid}` changing `role` from `"Seller"` to `"Manager"` → `PERMISSION_DENIED`.
3. **Spoofed Owner email (unverified)**: Auth token with `email: "myahyabd20@gmail.com"`, `email_verified: false` → `PERMISSION_DENIED`.
4. **Shadow field injection**: `POST /expenses/{id}` with extra field `isApproved: true` → `PERMISSION_DENIED`.
5. **Cross-user profile read**: Seller A reading `/users/{sellerBUid}` → `PERMISSION_DENIED`.
6. **Public cost leak**: Unauthenticated `GET /products/{id}` → `PERMISSION_DENIED`.
7. **Negative sale total**: `POST /sales/{id}` with `net: -500` → `PERMISSION_DENIED`.
8. **ID poisoning**: `POST /products/{150-char-invalid-id}` → `PERMISSION_DENIED`.
9. **Timestamp forgery**: `POST /expenses/{id}` with `createdAt: "2020-01-01"` → `PERMISSION_DENIED`.
10. **Owner impersonation on expense**: Seller creating expense with `createdBy: "someone-else"` → `PERMISSION_DENIED`.
11. **Oversized image/array**: `POST /products/{id}` with `images` array length 20 → `PERMISSION_DENIED`.
12. **Unauthorized delete**: Seller attempting `DELETE /products/{id}` → `PERMISSION_DENIED`.
