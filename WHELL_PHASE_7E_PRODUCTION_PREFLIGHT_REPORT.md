# WHELL — Phase 7E: Production Migration Preflight & Schema Compatibility Audit

**Project:** `D:\whell-store-updated\whell`  
**Production Target Ref:** `gaevrblykunymdothkoi` (`gaevrblykunymdothkoi.supabase.co`)  
**Staging Baseline Reference:** `obuzcvqfzkgmaicpzzad`  
**Execution Mode:** STRICT READ-ONLY (No `--linked`, no DDL/DML, no migrations moved)  
**Date:** 2026-12-29  

---

## Final Verdict

**BLOCKED — PRODUCTION PREFLIGHT INCOMPLETE**

No production PostgreSQL connection string (`DATABASE_URL` / `PROD_DB_URL`) is configured locally, and `supabase --linked` is prohibited. Therefore, while public REST checks and local migration comparisons succeeded, live `pg_catalog` inspection (`pg_constraint`, `pg_proc`, `pg_policies`, `pg_indexes`, `pg_trigger`, `role_table_grants`) and non-public row compatibility checks on `gaevrblykunymdothkoi` could **not** be executed directly.

---

## 1. Verified Production Identity (Phase A)
- **`.env.local` URL Hostname:** `gaevrblykunymdothkoi.supabase.co` (**PASS**).
- **Direct DB Connection String:** `HAS_DB_URL=false` (none configured locally; secrets redacted).

## 2. Baseline Schema & Migration Ordering (Phases B & E)
- `supabase/migrations/` contains only `0001` through `0014` in sequential order.
- Both [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql) and [0016_checkout_coalesce_fix.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0016_checkout_coalesce_fix.sql) remain in `supabase/migrations_proposed/` (outside `supabase/migrations/`).
- **Deployment Order (when separately authorized):**
  1. `0015_dynamic_storefront_foundation_final.sql` (schema foundation + visibility RLS)
  2. `0016_checkout_coalesce_fix.sql` (checkout `coalesce(...)` fix; independent of `0015` tables, safe after or before `0015`)
- **Live REST Verification on `gaevrblykunymdothkoi`:**
  - `public.products` (public): `4` rows (`fr-01`..`fr-04`, `status = 'published'`, `category` in `Runner`/`Trail`/`Low`, `price = 7999`).
  - `public.collections` (public): `1` row (`fit-rat`, `status = 'published'`).
  - `public.site_settings`: `1` row (`default`).
  - `public.media_assets` (public): `0` rows.
  - `public.categories` & `public.homepage_sections`: `404` (do not exist yet).

## 3. Migration 0015 Compatibility & Risks (Phase C & F)
- **Expected Compatibility (from `0001`–`0014` + staging `obuzcvqfzkgmaicpzzad` parity):**
  - Additive columns (`26`), new tables (`categories`, `homepage_sections`), and `10` FKs (`ON DELETE SET NULL`) do not conflict with `0001`–`0014`.
  - **Downtime / Locking Risk:** `ALTER TABLE public.products / collections / site_settings / media_assets` acquire brief `ACCESS EXCLUSIVE` locks while adding nullable/defaulted columns and replacing `products_status_check` / `media_assets_category_check`; `0015` is transactional (`BEGIN; ... COMMIT;`).
- **Unverified on Live Production (Blocked):**
  - Exact live `pg_constraint.conname` and `pg_get_constraintdef` for `products_status_check` and `media_assets_category_check`.
  - Whether any non-public (`draft` / `pending` / `deleted`) rows in `public.products` or `public.media_assets` have `NULL` or unexpected `status`/`category` values (which `0015`'s `DO $$` guard will safely abort on).

## 4. Migration 0016 Compatibility & Checkout Comparison (Phase D)
- **Staging-Verified Behavior:** `0016` replaces only `pg_catalog.coalesce(...)` → `coalesce(...)` inside `private.place_order_atomic`, preserving `SET search_path = ''`, `SECURITY DEFINER`, `postgres` ownership, `public.place_order` signature, and `{postgres=X/postgres}` ACL.
- **Unverified on Live Production (Blocked):** Live `pg_proc` definition, overloads, `proowner`, and `proacl` of `private.place_order_atomic` and `public.place_order` on `gaevrblykunymdothkoi` have not been queried directly.

---

## 5. Required Read-Only SQL Editor Preflight (Run on `gaevrblykunymdothkoi`)

To unblock the verdict, run these **read-only** queries in the Supabase Dashboard SQL Editor for `gaevrblykunymdothkoi` and share the results:

```sql
-- 1. Check migration history
SELECT version, name FROM supabase_migrations.schema_migrations ORDER BY version;

-- 2. Check existing CHECK constraints on products & media_assets
SELECT conrelid::regclass AS tbl, conname, pg_get_constraintdef(oid) AS def
FROM pg_constraint
WHERE conrelid IN ('public.products'::regclass, 'public.media_assets'::regclass)
  AND contype = 'c'
ORDER BY tbl::text, conname;

-- 3. Check aggregate non-public data compatibility (no PII)
SELECT status, count(*) FROM public.products GROUP BY status;
SELECT category, count(*) FROM public.media_assets GROUP BY category;

-- 4. Check live checkout RPC signatures, security, and ACLs
SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proconfig, p.proacl::text
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'private' AND p.proname = 'place_order_atomic')
   OR (n.nspname = 'public' AND p.proname = 'place_order')
ORDER BY n.nspname, p.proname;

-- 5. Check existing RLS policies on affected tables
SELECT tablename, policyname, permissive, roles, cmd
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('products', 'product_variants', 'collections', 'site_settings', 'media_assets')
ORDER BY tablename, policyname;
```
