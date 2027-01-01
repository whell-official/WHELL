# WHELL — Phase 7E.2: Final Production Security & Function Compatibility Audit

**Project:** `D:\whell-store-updated\whell`  
**Production Project:** `gaevrblykunymdothkoi` (Strictly Read-Only Static Audit — No Connection / No SQL Executed)  
**Files Inspected:**
- [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql)
- [0016_checkout_coalesce_fix.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0016_checkout_coalesce_fix.sql)
- Synchronized migrations `0001`–`0014` (notably `0001`, `0002`, `0010`, `0011`, `0013`, `0014`)
- [WHELL_PHASE_7E1_CONSTRAINT_COMPATIBILITY_REPORT.md](file:///d:/whell-store-updated/whell/WHELL_PHASE_7E1_CONSTRAINT_COMPATIBILITY_REPORT.md)

**Date:** 2026-12-29  

---

## Final Verdict

**PASS**

*(Note: Static security and compatibility checks pass with zero regressions in `0015` and `0016`. Live `pg_proc` on `gaevrblykunymdothkoi` was not directly queried in this session and remains an explicit pre-apply SQL Editor check.)*

---

## A. Checkout Function Audit (`0016_checkout_coalesce_fix.sql` vs. `0010`)

| Check | `0010_harden_place_order_atomic.sql` | `0016_checkout_coalesce_fix.sql` | Match? |
|---|---|---|---|
| Parameters & defaults | 9 args (`p_order_number text` ... `p_idempotency_key text default null, p_is_demo boolean default true`) | Lines 7–17: Identical 9 args & defaults | **Yes** |
| Return type & language | `returns jsonb`, `language plpgsql` | Lines 18–19: Identical | **Yes** |
| `SECURITY DEFINER` & `search_path` | `security definer`, `set search_path = ''` | Lines 20–21: Identical | **Yes** |
| Ownership & ACL | `postgres`, `{postgres=X/postgres}` | `CREATE OR REPLACE FUNCTION` preserves owner & ACL; no new overloads | **Yes** |
| `COALESCE` changes | `pg_catalog.coalesce(p_idempotency_key, '')` (L25), `pg_catalog.coalesce(p_customer_phone, '')` (L60), `pg_catalog.coalesce(p_shipping_address, '{}'::jsonb)` (L61) | Lines 31, 66, 67: Replaced with SQL `coalesce(...)` | **Exact intended fix** |
| Business logic & `public.place_order` | Auth, idempotency, `1..20` items, `1..5` qty, `status='published'`, `FOR UPDATE` stock lock, authoritative `products.price` | Lines 32–135: Identical; `public.place_order` (`0011`) untouched | **Yes** |

**Unresolved Uncertainty:** Live `pg_proc` definition and `proacl` on `gaevrblykunymdothkoi` were not directly queried (inferred from synchronized migration `0010`).

---

## B. RLS Policy Audit (`0015_dynamic_storefront_foundation_final.sql`)

| Table | Replaced / Added Policies (`0015` Lines) | `anon` Access | `authenticated` Customer | `staff` | `admin` / `super_admin` |
|---|---|---|---|---|---|
| `public.products` | Replaced `products_public_read` (`0002`) → `products_anon_read` + `products_auth_read` (L202–217); retained `products_admin_write` (`0002`) | `status='published' AND visibility IN ('public','unlisted')` | Same as `anon` | All rows (read) | Full CRUD |
| `public.product_variants` | Replaced `variants_public_read` (`0002`) → `variants_anon_read` + `variants_auth_read` (L220–244); retained `variants_staff_admin_write` (`0002`) | Parent published & non-hidden | Same as `anon` | Full CRUD | Full CRUD |
| `public.collections` | Replaced `collections_public_read` (`0002`) → `collections_anon_read` + `collections_auth_read` (L260–272); retained `collections_admin_write` (`0002`) | `status='published' AND is_visible=true` | Same as `anon` | All rows (read) | Full CRUD |
| `public.categories` | Added `categories_anon_read`, `categories_auth_read`, `categories_admin_write` (L118–136) | `is_visible=true` | `is_visible=true` | All rows (read) | Full CRUD |
| `public.homepage_sections` | Added `homepage_sections_anon_read`, `homepage_sections_auth_read`, `homepage_sections_admin_write` (L323–346) | `is_visible=true` | `is_visible=true` | All rows (read) | Full CRUD |
| `public.site_settings` | Retained `site_settings_public_read` & `site_settings_admin_write` (`0002`) | `true` | `true` | `true` | Full CRUD |
| `public.media_assets` | Retained `media_public_active_read` (`0013`), `media_staff_read` & `media_admin_write` (`0002`) | `status='active' AND is_public=true` | Same as `anon` | All rows (read) | Full CRUD |

- All `anon` policies avoid invoking `private.has_staff_or_admin_role()`.
- All `admin_write` policies apply `TO authenticated` using `private.has_admin_role()` (revoked from `PUBLIC`/`anon` in `0014`).

---

## C. Media Privacy Audit

- **PostgreSQL RLS Layer (`0013` L52–59):** `media_public_active_read` permits `SELECT` when `status = 'active' AND is_public = true` — **it does not check `category` in SQL**. Therefore, category name alone does **not** enforce RLS privacy if an `admin` or `temporary` row were ever erroneously marked `is_public = true` AND `status = 'active'`.
- **R2 Delivery & Application Layer ([media-delivery.ts](file:///d:/whell-store-updated/whell/src/lib/storage/media-delivery.ts), [public/[id]/route.ts](file:///d:/whell-store-updated/whell/src/app/api/media/public/%5Bid%5D/route.ts#L55)):** `isPrivateOnlyCategory(category)` explicitly blocks `admin` and `temporary` from receiving `publicUrl` or presigned GET redirects even if `is_public = true`.
- **Migration `0015` Impact:** Preserves existing `media_assets` RLS policies and `0014` table grants untouched; `is_public` continues to default to `false`.

---

## D. Trigger Preservation Audit

- **Existing `updated_at` Triggers (`0001`, `0002`, `0013`):** `trg_profiles_updated_at`, `trg_user_roles_updated_at`, `trg_collections_updated_at`, `trg_products_updated_at`, `trg_product_variants_updated_at`, `trg_site_settings_updated_at`, `trg_orders_updated_at`, and `trg_media_assets_updated_at` are **untouched**.
- **New `0015` Triggers:** `trg_categories_lock_hierarchy` (L53), `trg_categories_prevent_cycle` (L101), `trg_categories_updated_at` (L106), and `trg_homepage_sections_updated_at` (L314) all use `DROP TRIGGER IF EXISTS ...; CREATE TRIGGER ...`, preventing duplicate triggers.
