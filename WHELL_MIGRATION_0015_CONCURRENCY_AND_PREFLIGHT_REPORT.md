# WHELL — Migration 0015 Category Integrity & Final Preflight Report

**Project:** `D:\whell-store-updated\whell`  
**Target Migration:** [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql)  
**Supabase Project:** `gaevrblykunymdothkoi`  
**Date:** 2026-12-29  

---

## 1. Concurrent Category Hierarchy Fix (`private.prevent_category_cycle()`)

### Mechanism Implemented
- Added transaction-level advisory lock **before** the recursive CTE:
  ```sql
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('public.categories:hierarchy', 0)
  );
  ```
- **Trigger scope:** `BEFORE INSERT OR UPDATE OF parent_id ON public.categories` (`trg_categories_prevent_cycle`).
- **Self-parent check:** Preserved both in `CHECK (parent_id IS NULL OR parent_id <> id)` and in `private.prevent_category_cycle()`.
- **Maximum permitted depth:** **16 total levels** (15 ancestor hops above the inserted/updated node; `a.depth < 16` in CTE and `depth >= 16` triggers an exception).
- **Deadlock & isolation safety:**
  - Every `INSERT` or `UPDATE OF parent_id` acquires the exact same single advisory lock key (`'public.categories:hierarchy'`), eliminating lock-ordering deadlocks.
  - Non-`parent_id` updates and `SELECT` queries are not blocked by this lock.
  - Under PostgreSQL `READ COMMITTED`, `T2` blocks at `pg_advisory_xact_lock` until `T1` commits or rolls back; when `T2` proceeds, its `WITH RECURSIVE` statement obtains a fresh snapshot containing `T1`'s committed `parent_id`, preventing concurrent 2-node or multi-node cycles.

---

## 2. Schema Inventory Corrections (26 Added Columns & 10 Foreign Keys)

### 26 Added Columns (All Accounted For)
- **`public.products` (11):** `short_description`, `brand`, `sale_price`, `sku`, `category_id`, `is_featured`, `is_new_arrival`, `is_bestseller`, `visibility`, `seo_title`, `seo_description`.
- **`public.collections` (6):** `banner_media_id`, `thumbnail_media_id`, `display_order`, `is_visible`, `seo_title`, `seo_description`.
- **`public.site_settings` (6):** `store_name`, `currency`, `logo_media_id`, `favicon_media_id`, `navigation`, `footer`.
- **`public.media_assets` (3):** `media_role`, `alt_text`, `variant_id`.

### 10 Foreign Keys (Count Corrected from 9 → 10)
1. `categories.thumbnail_media_id` (`uuid`) → `media_assets(id)`
2. `categories.parent_id` (`text`) → `categories(id)`
3. `products.category_id` (`text`) → `categories(id)`
4. `collections.banner_media_id` (`uuid`) → `media_assets(id)`
5. `collections.thumbnail_media_id` (`uuid`) → `media_assets(id)`
6. `site_settings.logo_media_id` (`uuid`) → `media_assets(id)`
7. `site_settings.favicon_media_id` (`uuid`) → `media_assets(id)`
8. `homepage_sections.desktop_media_id` (`uuid`) → `media_assets(id)`
9. `homepage_sections.mobile_media_id` (`uuid`) → `media_assets(id)`
10. `media_assets.variant_id` (`uuid`) → `product_variants(id)`

---

## 3. Final SQL Preflight Status (`gaevrblykunymdothkoi`)

| Inspection Item | Status | Evidence / Reason |
|---|---|---|
| Existing column defaults | **NOT VERIFIED (Live)** | No `psql`/SQL Editor catalog access; inferred from `0001`–`0014` SQL files. |
| Existing `CHECK` constraints & names | **NOT VERIFIED (Live)** | Inferred from `0002` (`products_status_check`) and `0013` (`media_assets_category_check`); `0015` enforces runtime `v_match_count = 1` + definition match. |
| Existing foreign keys | **NOT VERIFIED (Live)** | Inferred from `0002` & `0013`. |
| Existing trigger definitions | **NOT VERIFIED (Live)** | `private.set_updated_at()` defined in `0001`; live `pg_trigger` not queried. |
| Existing RLS policies (`pg_policies`) | **NOT VERIFIED (Live)** | Inferred from `0001`–`0014`; live `pg_policies` not queried. |
| Applied migration versions | **PASS (Verified)** | `supabase migration list --linked` confirmed `0001`–`0014` applied; `0015` unapplied. |

---

## 4. Test Results

- **Application TypeScript & Unit Tests:**
  - `npm run typecheck`: **PASS** (`0` errors).
  - `npm test`: **PASS** (`35/35` unit tests, `0` failed, `0` skipped — note: these are Node/mocked unit tests, NOT PostgreSQL concurrency tests).
- **Database Concurrency & Boundary Tests (Isolated PostgreSQL):**
  - 1. Sequential valid parent assignment: **BLOCKED / NOT EXECUTED** (no local PostgreSQL/Docker DB available).
  - 2. Direct self-parent assignment: **BLOCKED / NOT EXECUTED**.
  - 3. Multi-node cycle creation: **BLOCKED / NOT EXECUTED**.
  - 4. Concurrent two-transaction cycle creation: **BLOCKED / NOT EXECUTED**.
  - 5. Concurrent valid updates to unrelated branches: **BLOCKED / NOT EXECUTED**.
  - 6. Maximum-depth boundary (16 levels): **BLOCKED / NOT EXECUTED**.

---

## 5. Restrictions Confirmed

- Migration `0015` was **not** executed against production.
- Checkout RPCs, prices, inventory, authentication, RBAC, and R2 were **not** modified.
- Phase 7C was **not** started.
