# WHELL — Migration 0015 Final SQL Audit

**Project:** `D:\whell-store-updated\whell`  
**Migration Audited:** [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql) (546 lines)  
**Supabase Project:** `gaevrblykunymdothkoi` (not modified)  
**Date:** 2026-12-29  

---

## 1. Files Inspected

- [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql) (full, lines 1–546)
- [WHELL_MIGRATION_0015_FINAL_VERIFICATION_ADDENDUM.md](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_FINAL_VERIFICATION_ADDENDUM.md)
- [service-utils.ts](file:///d:/whell-store-updated/whell/src/lib/services/service-utils.ts)
- [product-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/product-service.ts)
- [category-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/category-service.ts)
- [src/lib/products/index.ts](file:///d:/whell-store-updated/whell/src/lib/products/index.ts)
- Synchronized migrations `0001`–`0014`

---

## 2. Independent SQL Audit Findings

### A. Section 7a — Column Verification (26 Added Columns)
- **Status:** **PASS (Static)**
- `LEFT JOIN information_schema.columns` detects missing columns (`c.column_name IS NULL`), mismatched `data_type`, mismatched `is_nullable`, and mismatched `column_default` across all 26 columns (`11` on `products`, `6` on `collections`, `6` on `site_settings`, `3` on `media_assets`).

### B. Section 7b — CHECK Constraints
- **Status:** **PASS (Static)**
- `req.label` defect is resolved (`req.tbl || '.' || req.cname`).
- Named constraints (`categories_no_self_parent`, `products_status_check`, `media_assets_category_check`) and inline column `CHECK`s (`sale_price`, `visibility`, `section_type`, `cta_href`, `media_role`) are verified by normalized `pg_get_constraintdef` semantics.
- Pre-replacement `DO $$` blocks validate existing rows (including `IS NULL`) and require `v_match_count = 1` with exact `conname` AND normalized definition.

### C. Section 7c — Foreign Keys (10 Relationships)
- **Status:** **PASS (Static)**
- All 10 FKs verify `array_length(conkey, 1) = 1`, `array_length(confkey, 1) = 1`, exact source column `conkey[1]`, and exact target column `confkey[1] = 'id'`. Composite FKs are rejected.
- Deletion behaviors: `ON DELETE SET NULL` on all 10 optional/nullable references (preserving products, collections, categories, and media rows without cascading deletes).

### D. Category Hierarchy Concurrency
- **Status:** **PASS (Static) / BLOCKED (Runtime DB Test)**
- `trg_categories_lock_hierarchy` (`BEFORE INSERT OR UPDATE OF parent_id FOR EACH STATEMENT`) calls `private.lock_category_hierarchy()` (`SET search_path = pg_catalog`) acquiring `pg_advisory_xact_lock(hashtextextended('public.categories:hierarchy', 0))` before PostgreSQL takes row locks.
- `trg_categories_prevent_cycle` (`BEFORE INSERT OR UPDATE OF parent_id FOR EACH ROW`) runs `WITH RECURSIVE` cycle & 16-level depth validation (`SET search_path = pg_catalog, public`).
- Non-`parent_id` updates do not acquire the hierarchy lock.
- **Note:** Genuine two-connection PostgreSQL concurrency testing has not run because PostgreSQL/Docker is unavailable locally.

### E. Homepage CTA URL Validation
- **Status:** **PASS (Static & Unit-Tested in TS)**
- SQL `CHECK` and `isSafeCtaHref()` in [service-utils.ts](file:///d:/whell-store-updated/whell/src/lib/services/service-utils.ts) use consistent rules: allow `''`, relative `/` paths (excluding `//`, `/\`, `/%2f`, `/%5c`, `\`, whitespace, `%0x`/`%1x`/`%7f`, control chars), and `https://` with valid DNS labels and ports `1`–`65535`.

### F. Product Visibility Semantics
- **Status:** **PASS (Static & Unit-Tested)**
- `listPublishedProducts()` and `getProducts()` return only `visibility = 'public'` (excluding `unlisted` and `hidden`).
- `getPublishedProductBySlug()` allows `unlisted` for direct product URLs and rejects `hidden`.

### G. RLS, Grants & Security
- **Status:** **PASS (Static)**
- `products_public_read`, `variants_public_read`, and `collections_public_read` are replaced with split `anon` / `authenticated` policies so `hidden` rows cannot leak through permissive `OR` evaluation.
- `categories` and `homepage_sections` grant only `SELECT` (`anon, authenticated`) and `INSERT, UPDATE, DELETE` (`authenticated`).
- `media_public_active_read` (`0013`), `media_staff_read`, `media_admin_write`, and `site_settings` policies remain intact.

---

## 3. Application Regression & Test Results

- **Checkout, Pricing, Inventory, Auth, RBAC, R2:** Confirmed untouched. `sale_price` is nullable and unused by checkout.
- **`npm run typecheck`:** Exit code `0` (**PASS**).
- **`npm test`:** Exit code `0`, `36/36` mocked Node unit tests passed (`0` failed, `0` skipped).
- **Isolated PostgreSQL Execution:** **BLOCKED** (`psql`, `pg_ctl`, and `docker` are not installed on this host).

---

## 4. Final Verdict

**C. ISOLATED TESTING BLOCKED**

The SQL in `0015_dynamic_storefront_foundation_final.sql` passed static audit with zero remaining defects, but isolated PostgreSQL execution (including two-connection concurrency tests) cannot run on this host until a disposable Supabase project or PostgreSQL instance is provided.
