# WHELL — Migration 0015 Final Security & Forensic Hardening Report

**Project:** `D:\whell-store-updated\whell`  
**Supabase Project:** `gaevrblykunymdothkoi`  
**Final SQL Deliverable:** [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql)  
**Date:** 2026-12-29  

---

## 1. Executive Verdict

**APPROVED FOR ISOLATED TESTING**

*(Note: Production readiness is NOT claimed because no isolated PostgreSQL/Supabase container is available locally to execute the SQL DDL, and live `pg_constraint` names on `gaevrblykunymdothkoi` must still be confirmed via read-only SQL Editor preflight before any production apply.)*

---

## 2. Original Findings & Corrections Made

| # | Finding in `0015_dynamic_storefront_foundation_hardened.sql` | Correction in `0015_dynamic_storefront_foundation_final.sql` |
|---|---|---|
| 1 | Constraint matching used `conname = '...' OR pg_get_constraintdef(oid) ~* ...` — permitting drop by name alone without verifying semantic definition. | Replaced with strict **AND** matching: requires `conname = 'products_status_check'` (or `'media_assets_category_check'`), `v_match_count = 1`, **and** exact normalized `pg_get_constraintdef(oid)` match against the expected `CHECK` expression. Rejects `NULL` or unexpected row values before replacing. |
| 2 | `cta_href ~ '^(/\|https://)'` allowed protocol-relative URLs (`//example.com`) and control/whitespace characters. | Updated `CHECK` to require `cta_href = ''` or (`cta_href !~ '[[:space:]\x00-\x1F]'` AND (`cta_href ~ '^/([^/].*)?$'` OR `cta_href ~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?(/[^\s]*)?$'`)), plus `isSafeCtaHref()` in `service-utils.ts` and `homepage-service.ts`. |
| 3 | `categories_no_self_parent` only blocked 1-node self-cycles (`parent_id <> id`), not multi-node cycles (`A -> B -> C -> A`). | Added `private.prevent_category_cycle()` (`BEFORE INSERT OR UPDATE OF parent_id`) using a `WITH RECURSIVE` CTE (max depth 16) plus application-level cycle detection in `category-service.ts`. |
| 4 | `ADD COLUMN IF NOT EXISTS` did not verify pre-existing column types or nullability. | Added Section 7 `DO $$` verification against `information_schema.columns` asserting exact `data_type` and `is_nullable` for all 26 added columns, aborting transaction on mismatch. |

---

## 3. Existing Schema Evidence (Read-Only Verified)

- `supabase migration list --linked`: `0001`–`0014` synchronized; `0015` not applied.
- Read-only REST inspection (`gaevrblykunymdothkoi`):
  - `public.products`: 4 published rows (`fr-01`..`fr-04`, `status = 'published'`, `category` in `Runner`/`Trail`/`Low`, `price = 7999`).
  - `public.collections`: 1 published row (`fit-rat`, `status = 'published'`).
  - `public.categories` & `public.homepage_sections`: absent (`404 PGRST205`).
- `0001`–`0014` DDL review confirms `private.set_updated_at()`, `private.has_admin_role()`, and `private.has_staff_or_admin_role()` exist; `0014` revoked `PUBLIC`/`anon` EXECUTE on `private.has_admin_role()` and `private.is_super_admin()`.

---

## 4. Complete RLS Policy Matrix (Retained, Replaced, Added)

| Table | Policy Changes | `anon` | `authenticated` Customer | `staff` | `admin` / `super_admin` |
|---|---|---|---|---|---|
| `categories` | **New:** `categories_anon_read`, `categories_auth_read`, `categories_admin_write` | `is_visible = true` | `is_visible = true` | All rows (read) | Full CRUD |
| `homepage_sections` | **New:** `homepage_sections_anon_read`, `homepage_sections_auth_read`, `homepage_sections_admin_write` | `is_visible = true` | `is_visible = true` | All rows (read) | Full CRUD |
| `products` | **Replaced:** `products_public_read` → `products_anon_read` + `products_auth_read`. **Retained:** `products_admin_write` | `status='published' AND visibility IN ('public','unlisted')` | Same as `anon` | All rows (read) | Full CRUD |
| `product_variants` | **Replaced:** `variants_public_read` → `variants_anon_read` + `variants_auth_read`. **Retained:** `variants_staff_admin_write` | Parent published & non-hidden | Same as `anon` | Full CRUD | Full CRUD |
| `collections` | **Replaced:** `collections_public_read` → `collections_anon_read` + `collections_auth_read`. **Retained:** `collections_admin_write` | `status='published' AND is_visible = true` | Same as `anon` | All rows (read) | Full CRUD |
| `site_settings` | **Retained:** `site_settings_public_read`, `site_settings_admin_write` | `USING (true)` | `USING (true)` | `USING (true)` | Full CRUD |
| `media_assets` | **Retained (`0002` + `0013`):** `media_public_active_read`, `media_staff_read`, `media_admin_write` | `status='active' AND is_public=true` | Same as `anon` | All rows (read) | Full CRUD |

---

## 5. Constraint Verification Evidence

- `products_status_check`: Validated against `0002` (`status text not null default 'published' check (status in ('draft', 'published'))`), requiring `conname = 'products_status_check'` AND exact normalized `pg_get_constraintdef` match before replacement.
- `media_assets_category_check`: Validated against `0013` (`check (category in ('gallery', 'thumbnail', 'feature', 'model', 'layer', 'collection', 'branding', 'admin', 'temporary'))`), requiring `conname = 'media_assets_category_check'` AND exact normalized `pg_get_constraintdef` match before adding `'homepage'`.
- All unrelated `CHECK` constraints remain untouched.

---

## 6. Test Results

- **Passed (Non-Mutating):**
  - `npm run typecheck`: exited with code `0`.
  - `npm test`: `35/35` unit tests passed (`0` failed, `0` skipped), including new tests in `tests/services.test.ts` verifying `isSafeCtaHref` (rejecting `//evil.example`, `javascript:`, `data:`) and multi-node category cycle rejection.
- **Not Executed / Blocked:**
  - Live SQL execution of `0015_dynamic_storefront_foundation_final.sql` against an isolated PostgreSQL/Supabase instance (no local PostgreSQL/Docker DB running; production execution prohibited).

---

## 7. Unresolved Risks & Rollback Strategy

- **Unresolved Risks:** Exact `pg_constraint.conname` on `gaevrblykunymdothkoi` (`products_status_check`, `media_assets_category_check`) is inferred from migrations `0002`/`0013` and has not yet been confirmed by a live `pg_constraint` SQL Editor query. If the live auto-generated name differs, the `v_match_count <> 1` guard will safely abort `0015` without modifying anything.
- **Rollback Strategy:**
  - *Execution failure:* Wrapped in `BEGIN; ... COMMIT;` — rolls back atomically.
  - *Post-apply non-destructive rollback:* Keep `products.category`, `products.price`, `orders`, and `public/images/*` intact; revert app code without dropping data.
  - *Full schema rollback (only before new CMS data is depended upon):* Drop `homepage_sections`, `products.category_id`, `categories`, `private.prevent_category_cycle()`, added columns, and restore `0002` SELECT policies & `CHECK` constraints.
