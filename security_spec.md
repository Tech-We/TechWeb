# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **User Profile (`/users/{userId}`)**: Only the verified Google account whose `request.auth.uid == userId` and `email_verified == true` may read, create, or update their own profile. Blanket `list` is denied. `ownerUid` and `createdAt` are immutable.
2. **Inventory Products (`/users/{userId}/productos/{productId}`)**: Every product belongs strictly to an existing `/users/{userId}` parent document. Only `ownerUid == request.auth.uid` can read, list (via `where('ownerUid', '==', uid)`), create, update, or delete. `costo`, `precio`, `stock` must be non-negative numbers.
3. **Repair Orders (`/users/{userId}/reparaciones/{repairId}`)**: Every repair order belongs to `/users/{userId}` and requires `estado` to be one of `'En Reparación' | 'Listo para Entregar' | 'Retirado'` and non-negative numeric amounts. `id`, `n_orden`, `ownerUid`, and `createdAt` are immutable after creation.
4. **Sale Records (`/users/{userId}/historial/{saleId}`)**: Every sale belongs to `/users/{userId}`. Optional `items` list is bounded to `<= 100` entries of map type with strict key validation. All string fields enforce explicit `.size()` limits. `n_recibo`, `ownerUid`, and `createdAt` are immutable after creation.
5. **Public Catalog Metadata (`/catalogos/{catalogId}`)**: Sanitized storefront info (`ownerUid`, `storeName`, `address`, `contact`, timestamps) — contains zero user emails or internal metrics. Direct `get` is permitted by valid `catalogId`; blanket `list` is denied. Only `isVerifiedOwner(catalogId)` (`email_verified == true`) may write.
6. **Public Catalog Items (`/catalogos/{catalogId}/items/{itemId}`)**: Sanitized customer product entries (`ownerUid`, `codigo`, `nombre`, `categoria`, `precio`, `stock`, optional `imagen`, timestamps) — internal wholesale `costo` is strictly forbidden via `hasOnly`. Optional `imagen` (also allowed on `Product`) is capped at `200000` chars and strictly restricted to empty string, `https://...` URLs (`<= 1998` chars), or raster `data:image/(jpeg|png|webp);base64,...` strings (no `javascript:`, `http://`, or `image/svg+xml`). Customers may `get` or `list` scoped to `catalogId` (`resource.data.ownerUid == catalogId`). Only `isVerifiedOwner(catalogId)` with valid parent `/catalogos/{catalogId}` may create, update, or delete.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. Unauthenticated `get` / `list` / `create` on `/users/uid1/productos/p1`.
2. Verified user `uid2` attempting `get` or `list` on `/users/uid1/productos`.
3. `create` product with `ownerUid: "uid2"` while signed in as `uid1` (Identity Spoofing).
4. `create` product with extra ghost field `isAdmin: true` (Shadow Field Attack).
5. `update` product changing `ownerUid` or `createdAt` (Immortal Field Tampering).
6. `create` product with `nombre` exceeding 160 characters or empty `codigo` (Resource Poisoning).
7. `create` product with negative `stock: -5` or negative `precio: -100`.
8. `create` repair order under `/users/uid1/reparaciones/r1` when `/users/uid1` parent profile does not exist (Orphaned Record).
9. `create` repair order with invalid `estado: "Gratis"`.
10. `create` sale record with client-forged past `createdAt` timestamp instead of `request.time`.
11. `create` sale record with `items` containing `> 100` elements or `items[0]` as a raw string instead of map.
12. `get` or `list` on `/users` collection to scrape user emails (PII Blanket Read).
13. Blanket `list` on `/catalogos` to enumerate all storefronts (Directory Scraping).
14. `create` or `update` on `/catalogos/uid1/items/p1` containing internal `costo` field or written by `uid2` (Wholesale Cost Leak / Cross-Tenant Tampering).
15. `create` or `update` product/catalog item with `imagen` exceeding 200,000 characters, `javascript:alert(1)`, `http://...`, or `data:image/svg+xml;base64,...` (Oversized Payload / Stored XSS).
