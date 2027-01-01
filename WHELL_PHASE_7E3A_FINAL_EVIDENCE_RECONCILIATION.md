# WHELL — Phase 7E.3A: Production Evidence Reconciliation Correction

**Project:** `D:\whell-store-updated\whell`  
**Production Project:** `gaevrblykunymdothkoi` (Read-Only Reconciliation — No Connection / No SQL Executed)  
**Date:** 2026-12-29  

---

## Final Verdict

**BLOCKED — REMAINING MEDIA PRIVACY EVIDENCE PENDING**

All checkout function (`0016`) and RLS policy (`0015`) comparisons against previously supplied live production evidence **PASS**. Only **one** live production check remains outstanding (`category, status, is_public` breakdown on `public.media_assets`).

---

## 1. Previously Supplied Live Production Evidence (`gaevrblykunymdothkoi`)

### 1.1 Checkout Functions (`0016_checkout_coalesce_fix.sql` Comparison) — **PASS**
- **Supplied `private.place_order_atomic` & `public.place_order` Metadata:**
  - Owner: `postgres`
  - `SECURITY DEFINER`: `true`
  - `search_path`: `""` (empty)
  - Existing ACLs: preserved (`{postgres=X/postgres}` on private; `{postgres=X/postgres,authenticated=X/postgres}` on public)
  - `public.place_order` delegates directly to `private.place_order_atomic`
- **Supplied `pg_get_functiondef` Body vs. `0016_checkout_coalesce_fix.sql`:**
  - Every parameter, default (`p_idempotency_key text default null, p_is_demo boolean default true`), return type (`jsonb`), auth check (`p_user_id is null`), idempotency conflict check, `1..20` items / `1..5` qty validation, `status = 'published'`, `FOR UPDATE` variant stock lock, stock decrement, `orders`/`order_items` insert, and `subtotal` calculation match **100%**.
  - The **only** change in `0016` (lines 31, 66, 67) is replacing the three invalid `pg_catalog.coalesce(...)` expressions (`p_idempotency_key`, `p_customer_phone`, `p_shipping_address`) with SQL `coalesce(...)`.
  - `CREATE OR REPLACE FUNCTION` introduces **no** new overloads and preserves owner, `SECURITY DEFINER`, `search_path = ''`, and ACLs.

### 1.2 Production Constraints & RLS Policies (`0015_dynamic_storefront_foundation_final.sql` Comparison) — **PASS**
- **Constraints (7E.1):** `products_status_check` (`'draft'`, `'published'`, 4 `published` rows) and `media_assets_category_check` (9 categories, `admin: 2`, `temporary: 4`) match `0015`'s exact pre-validation and replacement blocks.
- **Supplied `pg_policies` vs. `0015`:**
  - `products`: `products_public_read` replaced by `products_anon_read` (`status='published' AND visibility IN ('public','unlisted')`) + `products_auth_read`; `products_admin_write` preserved.
  - `product_variants`: `variants_public_read` replaced by `variants_anon_read` + `variants_auth_read`; `variants_staff_admin_write` preserved.
  - `collections`: `collections_public_read` replaced by `collections_anon_read` (`status='published' AND is_visible=true`) + `collections_auth_read`; `collections_admin_write` preserved.
  - `site_settings`: `site_settings_public_read` and `site_settings_admin_write` preserved.
  - `media_assets`: `media_public_active_read`, `media_staff_read`, and `media_admin_write` preserved untouched.

---

## 2. Static Source Inspection

- **Unlisted Product Paths:** `listPublishedProducts()` ([product-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/product-service.ts)), `loadCatalog()`, `getProducts()`, `getFeatured()`, `getNewArrivals()`, `getRelated()`, `/shop`, `/collections/[slug]`, and `/sitemap.xml` exclude `unlisted` and `hidden`; `getPublishedProductBySlug()` / `/products/[slug]` allows `unlisted` and rejects `hidden`, `draft`, and `archived`.
- **Media Privacy Layers:**
  - **Application/R2 Layer ([media-delivery.ts](file:///d:/whell-store-updated/whell/src/lib/storage/media-delivery.ts), [public/[id]/route.ts](file:///d:/whell-store-updated/whell/src/app/api/media/public/%5Bid%5D/route.ts)):** `isPrivateOnlyCategory()` blocks `admin` and `temporary` even if `is_public = true`.
  - **Database RLS Layer (`0013`):** `media_public_active_read` checks `status = 'active' AND is_public = true` (does not check `category` in SQL; follow-up migration `0017` recommended to add `AND category NOT IN ('admin', 'temporary')`).

---

## 3. Staging-Only Evidence (`obuzcvqfzkgmaicpzzad` — Non-Production)

- `0015` passed `T1` rollback, `T2` clean apply, `T3` idempotency, RLS role tests, `T5a`/`T5b` two-connection concurrency, and snapshot diff.
- Phase 7D verified `product-service.ts` visibility (`p_pub` listed, `p_unl` direct-slug only) and `0016` checkout (`J1`–`J4` + concurrent oversell protection).

---

## 4. Remaining Live Production Evidence (**BLOCKED / PENDING**)

Execute this single read-only query in the `gaevrblykunymdothkoi` SQL Editor to confirm no existing `admin` or `temporary` asset has `is_public = true` (or `status = 'active'` with `is_public = true`):

```sql
SELECT category, status, is_public, COUNT(*) AS total
FROM public.media_assets
GROUP BY category, status, is_public
ORDER BY category, status, is_public;
```
