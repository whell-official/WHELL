# WHELL — Phase 7D: Migration 0015 Integration Defect Remediation Report

**Project:** `D:\whell-store-updated\whell`  
**Staging Project Ref:** `obuzcvqfzkgmaicpzzad` (`db.obuzcvqfzkgmaicpzzad.supabase.co:5432`)  
**Production Project Ref (Untouched):** `gaevrblykunymdothkoi`  
**Date:** 2026-12-29  

---

## Final Verdict

**PASS — BOTH DEFECTS RESOLVED AND VERIFIED**

*(Staging-only verification complete. Production deployment is NOT authorized by this report.)*

---

## 1. Root Cause & Remediation Summary

### Defect A — Product Visibility Integration (`PRODUCT_SELECT` & Listing Filter)
- **Root Cause:** `PRODUCT_SELECT` in [product-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/product-service.ts#L16-L18) omitted `visibility` and the new Migration `0015` columns, so `listPublishedProducts()` received `visibility: undefined` from Supabase PostgREST and defaulted `unlisted` rows to `"public"`.
- **Fix Applied:**
  - Updated `PRODUCT_SELECT` in [product-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/product-service.ts#L16-L17) to select `visibility`, `short_description`, `brand`, `sale_price`, `sku`, `category_id`, `is_featured`, `is_new_arrival`, `is_bestseller`, `seo_title`, and `seo_description`.
  - Added `.eq("visibility", "public")` in `listPublishedProducts()` alongside `.filter((p) => p.visibility === "public")` so listings, search, and collections exclude `unlisted`, `hidden`, `draft`, and `archived` products.
  - Preserved direct-slug access to `unlisted` products (`getPublishedProductBySlug`) while rejecting `hidden`, `draft`, and `archived`, and preserved full administrative visibility in `listAdminProducts()` and `getProductById(..., { includeDrafts: true })`.
  - Added admin visibility regression coverage in [services.test.ts](file:///d:/whell-store-updated/whell/tests/services.test.ts).

### Defect B — Pre-Existing Checkout RPC (`pg_catalog.coalesce`)
- **Root Cause:** `private.place_order_atomic` (from `0010_harden_place_order_atomic.sql`) called `pg_catalog.coalesce(p_idempotency_key, '')` and `pg_catalog.coalesce(p_customer_phone, '')`. In PostgreSQL 17.12, `COALESCE` is a SQL keyword expression, not a `pg_catalog` function, failing with `SQLSTATE 42883: function pg_catalog.coalesce(text, unknown) does not exist`.
- **Fix Applied:** Created forward-only correction migration [0016_checkout_coalesce_fix.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0016_checkout_coalesce_fix.sql) (historical `0010` untouched) replacing `pg_catalog.coalesce(...)` with `coalesce(...)`.

---

## 2. Function Signature & Security Configuration Comparison (`0016`)

| Attribute | Before `0016` (`place_order_before.json`) | After `0016` (`place_order_after_0016.json`) |
|---|---|---|
| `private.place_order_atomic` signature | 9-arg `(p_order_number text, p_user_id uuid, ..., p_is_demo boolean)` | **Identical** (1 overload) |
| `public.place_order` signature | 8-arg `(p_order_number text, ..., p_is_demo boolean)` | **Identical** (1 overload) |
| Owner / `SECURITY DEFINER` | `postgres` / `true` | **Identical** (`postgres` / `true`) |
| `search_path` | `["search_path=\"\""]` | **Identical** (`["search_path=\"\""]`) |
| ACL / Grants | `private`: `{postgres=X/postgres}`; `public`: `{postgres=X/postgres,authenticated=X/postgres}` | **Identical** |

---

## 3. Before / After Test Results

| Check | Before Remediation | After Remediation | Evidence |
|---|---|---|---|
| `npm run typecheck` | PASS (`0`) | **PASS** (`0`) | Exit code `0` |
| `npm test` | PASS (`36/36`) | **PASS** (`36/36`) | Exit code `0` (`0` failed, `0` skipped) |
| `0016` Apply & Idempotency (Staging) | N/A | **PASS** | Executed twice cleanly; `COUNT=2` ([place_order_after_0016.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/checkout/place_order_after_0016.json)) |
| Live Staging Product Visibility | **FAIL** (`["p_pub","p_unl"]`) | **PASS** (`["p_pub"]` in listing; `p_unl` direct-slug only; `p_hid`/`p_drf`/`p_arc` rejected) | [app_visibility_after_7d.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/visibility/app_visibility_after_7d.json) |
| **J1** Demo Checkout (`price=7999`, `sale=4999`, `qty=2`) | **FAIL** (`42883`) | **PASS** (`subtotal=15998`, `payment_status='demo'`, `is_demo=true`, `stock: 5→3`) | [checkout_regression_after_7d.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/checkout/checkout_regression_after_7d.json) |
| **J2** Non-Demo Checkout (`UK 9`, `qty=2`) | **FAIL** (`42883`) | **PASS** (`subtotal=15998`, `payment_status='pending'`, `is_demo=false`, `stock: 5→3`) | [checkout_regression_after_7d.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/checkout/checkout_regression_after_7d.json) |
| **J3** Idempotency Retry (`stg-idem-j1`) | **FAIL** (`42883`) | **PASS** (`duplicate=true`, same `order_id`, `stock=3`) | [checkout_regression_after_7d.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/checkout/checkout_regression_after_7d.json) |
| **J4** Insufficient Stock + Draft/Archived + Concurrent Oversell | **FAIL** (`42883`) | **PASS** (`P0001` on low stock, `p_drf`, `p_arc`; 1 of 2 concurrent buys succeeded, `stock: 3→1`) | [checkout_regression_after_7d.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/checkout/checkout_regression_after_7d.json) |

---

## 4. Remaining Blockers / Notes

- Production `gaevrblykunymdothkoi` still has `0001`–`0014` applied; both [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql) and [0016_checkout_coalesce_fix.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0016_checkout_coalesce_fix.sql) remain in `supabase/migrations_proposed/` awaiting separate production preflight and owner approval.
