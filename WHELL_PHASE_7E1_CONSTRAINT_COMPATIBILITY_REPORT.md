# WHELL — Phase 7E.1: Final Production Constraint Compatibility Report

**Project:** `D:\whell-store-updated\whell`  
**Production Project:** `gaevrblykunymdothkoi` (Read-Only Static Comparison — No Connection / No SQL Executed)  
**Inspected File:** [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql)  
**Date:** 2026-12-29  

---

## Final Verdict

**PASS**

All supplied production constraint definitions (`products_status_check` and `media_assets_category_check`) and existing production data counts (`published: 4`, `admin: 2`, `temporary: 4`) are 100% compatible with [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql).

---

## 1. `products_status_check` & Product Visibility Model

### SQL Line References (`0015_dynamic_storefront_foundation_final.sql`)
- **Lines 149–150:** Adds separate `visibility` column (`visibility text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'hidden', 'unlisted'))`).
- **Lines 154–192:** Pre-validates all `products.status` rows (`IS NULL OR NOT IN ('draft','published','archived')`), verifies `conname = 'products_status_check'` (`v_match_count = 1`) and normalized `pg_get_constraintdef(oid)`, and drops `products_status_check`.
- **Lines 195–197:** Re-adds `products_status_check`:
  ```sql
  ALTER TABLE public.products
    ADD CONSTRAINT products_status_check
    CHECK (status IN ('draft', 'published', 'archived'));
  ```
- **Lines 202–214:** Updates RLS `products_anon_read` / `products_auth_read` to enforce `status = 'published' AND visibility IN ('public', 'unlisted')` (preserving `status` and `visibility` as distinct axes).
- **Lines 469 & 484:** Section 7b post-migration verification checks `products_status_check` (`'draft'`, `'published'`, `'archived'`) and `visibility` (`'public'`, `'hidden'`, `'unlisted'`).

### Old vs. New Allowed Values & Production Compatibility
| Aspect | Production Baseline | Proposed `0015` |
|---|---|---|
| `products_status_check` | `'draft'`, `'published'` | `'draft'`, `'published'`, `'archived'` |
| `visibility` (separate column) | *(did not exist)* | `'public'` (default), `'hidden'`, `'unlisted'` |
| Existing production rows (`published: 4`) | `4` rows | **100% Compatible** (`published` remains valid; existing rows receive `visibility = 'public'`) |

---

## 2. `media_assets_category_check` & Media Role

### SQL Line References (`0015_dynamic_storefront_foundation_final.sql`)
- **Lines 352–353:** Adds separate `media_role` column (`media_role text NOT NULL DEFAULT 'gallery' CHECK (media_role IN ('primary', 'gallery', 'thumbnail', 'banner_desktop', 'banner_mobile', 'feature', 'layer', 'model', 'brand'))`).
- **Lines 358–396:** Pre-validates all `media_assets.category` rows, verifies `conname = 'media_assets_category_check'` (`v_match_count = 1`) and normalized `pg_get_constraintdef(oid)`, and drops `media_assets_category_check`.
- **Lines 399–401:** Re-adds `media_assets_category_check`:
  ```sql
  ALTER TABLE public.media_assets
    ADD CONSTRAINT media_assets_category_check
    CHECK (category IN ('gallery', 'thumbnail', 'feature', 'model', 'layer', 'collection', 'branding', 'homepage', 'admin', 'temporary'));
  ```
- **Lines 470 & 487:** Section 7b post-migration verification checks `media_assets_category_check` and `media_role`.

### Old vs. New Allowed Values & Production Compatibility
| Aspect | Production Baseline (9 categories) | Proposed `0015` (10 categories) |
|---|---|---|
| Preserved categories | `gallery`, `thumbnail`, `feature`, `model`, `layer`, `collection`, `branding`, `admin`, `temporary` | **All 9 preserved unchanged** |
| Added category | — | `homepage` |
| Existing production rows (`admin: 2`, `temporary: 4`) | `6` rows | **100% Compatible** (`admin` and `temporary` remain valid and private) |

---

## 3. Constraint Replacement Risks

1. **Table Locking:** `ALTER TABLE ... DROP CONSTRAINT / ADD CONSTRAINT` acquires a brief `ACCESS EXCLUSIVE` lock on `public.products` (4 rows) and `public.media_assets` (6 rows); impact is negligible and wrapped in `BEGIN; ... COMMIT;`.
2. **Exact `pg_get_constraintdef` Formatting:** `0015` checks normalized `pg_get_constraintdef(oid)` (`check((status=any(array['draft'::text,'published'::text])))` and `check((category=any(array[...])))`), which matches PostgreSQL's standard `IN (...)` representation for `text` columns. If an unexpected definition existed, `0015` aborts atomically before altering constraints.
