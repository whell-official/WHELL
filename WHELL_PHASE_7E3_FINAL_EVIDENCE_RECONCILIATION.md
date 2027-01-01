# WHELL — Phase 7E.3: Final Live Evidence Reconciliation

**Project:** `D:\whell-store-updated\whell`  
**Production Project:** `gaevrblykunymdothkoi` (Read-Only Reconciliation — No Connection / No SQL Executed)  
**Date:** 2026-12-29  

---

## Final Verdict

**BLOCKED — LIVE EVIDENCE INCOMPLETE**

All static code, migration, and staging checks are reconciled, **but** live `pg_get_functiondef` output for `private.place_order_atomic` and `public.place_order` from **production `gaevrblykunymdothkoi`** has not yet been supplied or queried.

---

## 1. Verified Facts (Observed in Files & Prior Outputs)

- **Migrations Synchronized:** Local `supabase/migrations/` (`0001`–`0014`) matches `supabase migration list --linked` (`0001`–`0014`).
- **Production Constraint Baseline (Supplied in 7E.1):** `products_status_check` (`'draft'`, `'published'`, 4 `published` rows) and `media_assets_category_check` (9 categories, `admin: 2`, `temporary: 4`) match `0015_dynamic_storefront_foundation_final.sql`.
- **Unlisted Product Paths (Verified in Source):**
  - `listPublishedProducts()` ([product-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/product-service.ts#L118-L162)): Enforces `.eq("status", "published").eq("visibility", "public")` + `.filter((p) => p.visibility === "public")`.
  - `loadCatalog()` ([server.ts](file:///d:/whell-store-updated/whell/src/lib/catalog/server.ts)) & `getProducts()` / `getFeatured()` / `getNewArrivals()` / `getRelated()` ([index.ts](file:///d:/whell-store-updated/whell/src/lib/products/index.ts)): Exclude `unlisted` and `hidden` across `/shop`, `/`, `/collections/[slug]`, related products, and `/sitemap.xml`.
  - `getPublishedProductBySlug()` ([product-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/product-service.ts#L172-L202)) & `/products/[slug]`: Allows `unlisted` for direct-slug access and rejects `hidden`, `draft`, and `archived`.
- **Application Media Privacy ([media-delivery.ts](file:///d:/whell-store-updated/whell/src/lib/storage/media-delivery.ts), [public/[id]/route.ts](file:///d:/whell-store-updated/whell/src/app/api/media/public/%5Bid%5D/route.ts#L55)):** `isPrivateOnlyCategory()` blocks `admin` and `temporary` from public delivery even if `is_public = true`.

---

## 2. Static Inferences

- Based on `0010_harden_place_order_atomic.sql` and `0011_harden_place_order_wrapper.sql` (and staging `obuzcvqfzkgmaicpzzad` parity), `0016_checkout_coalesce_fix.sql` is inferred to match production's pre-0016 `private.place_order_atomic` definition except for replacing `pg_catalog.coalesce(...)` with `coalesce(...)`.
- Migration `0015` preserves `media_public_active_read` (`0013`) and `0014` table/function privileges untouched.

---

## 3. Missing Live Evidence (Production `gaevrblykunymdothkoi`)

- **Missing:** Live `pg_get_functiondef` output, `proowner`, `prosecdef`, `proconfig`, and `proacl` for `private.place_order_atomic` and `public.place_order` directly from `gaevrblykunymdothkoi`.
- **Missing:** Live `pg_policies` output from `gaevrblykunymdothkoi`.

*(To unblock, run Query #4 and Query #5 from Section 5 of [WHELL_PHASE_7E_PRODUCTION_PREFLIGHT_REPORT.md](file:///d:/whell-store-updated/whell/WHELL_PHASE_7E_PRODUCTION_PREFLIGHT_REPORT.md) with `pg_get_functiondef(p.oid)` in the `gaevrblykunymdothkoi` SQL Editor.)*

---

## 4. Security Recommendations & Follow-Up Migrations

1. **Database-Layer Media Privacy Hardening (Optional Follow-Up `0017`):**
   - `media_public_active_read` (`0013`) currently checks `status = 'active' AND is_public = true` without excluding `category IN ('admin', 'temporary')` at the RLS layer.
   - Recommend a separate future migration updating `media_public_active_read` to `status = 'active' AND is_public = true AND category NOT IN ('admin', 'temporary')` (and/or `CHECK (category NOT IN ('admin', 'temporary') OR is_public = false)`) so database RLS enforces the same invariant as `isPrivateOnlyCategory()`.
2. **Checkout `unlisted` Product Behavior:**
   - `private.place_order_atomic` checks `status = 'published'` (intentionally allowing purchases via direct `unlisted` product URLs, while rejecting `draft` and `archived`).
