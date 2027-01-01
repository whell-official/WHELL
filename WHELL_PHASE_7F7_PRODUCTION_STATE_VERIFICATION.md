# WHELL — Phase 7F.7: Production Migration State Verification

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase Project:** `gaevrblykunymdothkoi`  
**Date:** 2027-01-01  
**Mode:** Strictly Read-Only Production Inspection (No Mutations Executed)

---

## 1. Summary & Classification Matrix

| Requirement | Status | Evidence / Reason |
|---|---|---|
| 1. `PROD_DB_URL` configured in agent shell | **BLOCKED** | `$env:PROD_DB_URL` is not set in the agent shell (`False`). Owner supplied live read-only SQL Editor outputs directly from `gaevrblykunymdothkoi` for Queries #1–#4. |
| 2. `npx supabase --version` | **VERIFIED** | `2.111.0` |
| 3. `npx supabase migration list --db-url "$env:PROD_DB_URL"` | **BLOCKED (CLI) / VERIFIED (SQL)** | CLI command could not run from agent shell without `PROD_DB_URL`; equivalent `supabase_migrations.schema_migrations` verified directly via SQL Editor (see #4). |
| 4. `supabase_migrations.schema_migrations` (`0015`, `0016`, `0017`) | **VERIFIED** | Live production rows: `0013` (`media_assets_r2_preparation`), `0014` (`harden_media_assets_and_private_privileges`), `0015` (`dynamic_storefront_foundation_final`), `0016` (`checkout_coalesce_fix`). `0017` is not yet recorded in `schema_migrations`. |
| 5. Live `private.place_order_atomic` via `pg_get_functiondef` | **VERIFIED** | Live `pg_get_functiondef` matches `0016_checkout_coalesce_fix.sql`: uses `coalesce(p_idempotency_key, '')`, `coalesce(p_customer_phone, '')`, `coalesce(p_shipping_address, '{}'::jsonb)` with `pg_catalog.btrim(...)` and `pg_catalog.jsonb_build_object(...)`. |
| 6. `private.place_order_atomic` owner, `SECURITY DEFINER`, `search_path`, ACLs, signature | **VERIFIED** | Owner `postgres`, `security_definer = true`, `SET search_path TO ''`, `proacl = {postgres=X/postgres}`, signature `(p_order_number text, p_user_id uuid, p_customer_name text, p_customer_email text, p_customer_phone text, p_shipping_address jsonb, p_items jsonb, p_idempotency_key text DEFAULT NULL::text, p_is_demo boolean DEFAULT true)`. |
| 7. `public.place_order` wrapper unchanged | **VERIFIED** | Owner `postgres`, `security_definer = true`, `SET search_path TO ''`, `proacl = {postgres=X/postgres,authenticated=X/postgres}`, body unchanged (`v_uid := (select auth.uid())`, delegates to `private.place_order_atomic`). |
| 8. Live `media_public_active_read` policy | **VERIFIED** | `PERMISSIVE`, `SELECT`, roles `{anon,authenticated}`, `qual = ((status = 'active'::text) AND (is_public = true) AND (category <> ALL (ARRAY['admin'::text, 'temporary'::text])))`, `with_check = null`. |
| 9. No mutations / `migration repair` / `db push` / deploy / R2 changes | **VERIFIED** | Strictly read-only inspection only; zero mutations executed. |
| 10. No credentials exposed | **VERIFIED** | No passwords, keys, or connection strings printed or written. |

---

## 2. Live Production Evidence (`gaevrblykunymdothkoi`)

### 2.1 `supabase_migrations.schema_migrations` (Query #1 — VERIFIED)
```csv
version,name
0013,media_assets_r2_preparation
0014,harden_media_assets_and_private_privileges
0015,dynamic_storefront_foundation_final
0016,checkout_coalesce_fix
```
- `0015` and `0016` are both **applied and recorded** in `schema_migrations`.
- `0017` is **not yet recorded** in `schema_migrations` (its policy is already live on production, and its canonical file remains at `supabase/migrations_proposed/0017_media_public_read_privacy_hardening.sql`).

### 2.2 Function Metadata (Query #2 — VERIFIED)
- **`public.place_order`**
  - Args: `p_order_number text, p_customer_name text, p_customer_email text, p_customer_phone text, p_shipping_address jsonb, p_items jsonb, p_idempotency_key text, p_is_demo boolean`
  - Owner: `postgres`, `security_definer = true`, `proconfig = ["search_path=\"\""]`, `proacl = {postgres=X/postgres,authenticated=X/postgres}`
- **`private.place_order_atomic`**
  - Args: `p_order_number text, p_user_id uuid, p_customer_name text, p_customer_email text, p_customer_phone text, p_shipping_address jsonb, p_items jsonb, p_idempotency_key text, p_is_demo boolean`
  - Owner: `postgres`, `security_definer = true`, `proconfig = ["search_path=\"\""]`, `proacl = {postgres=X/postgres}`

### 2.3 Full Function Definitions (Query #3 — VERIFIED)
- **`public.place_order`:** Confirmed unchanged wrapper calling `private.place_order_atomic` with `v_uid := (select auth.uid())`.
- **`private.place_order_atomic`:** Confirmed live with the `0016_checkout_coalesce_fix.sql` body:
  - `v_key text := nullif(pg_catalog.btrim(coalesce(p_idempotency_key, '')), '');`
  - `coalesce(p_customer_phone, '')`
  - `coalesce(p_shipping_address, '{}'::jsonb)`
  - `SECURITY DEFINER`, `SET search_path TO ''`

### 2.4 Live `media_public_active_read` Policy (Query #4 — VERIFIED)
```csv
schemaname,tablename,policyname,permissive,roles,cmd,qual,with_check
public,media_assets,media_public_active_read,PERMISSIVE,"{anon,authenticated}",SELECT,"((status = 'active'::text) AND (is_public = true) AND (category <> ALL (ARRAY['admin'::text, 'temporary'::text])))",null
```

---

## 3. Conclusion

Production project `gaevrblykunymdothkoi` is **consistent and healthy** through migration **`0016`**:
- `0015_dynamic_storefront_foundation_final` is applied and recorded.
- `0016_checkout_coalesce_fix` is applied and recorded, and `private.place_order_atomic` + `public.place_order` match the expected definitions, ownership, `SECURITY DEFINER`, `search_path`, and ACLs.
- `media_public_active_read` already enforces the `0017` privacy predicate (`category <> ALL (ARRAY['admin'::text, 'temporary'::text])`).
- The only remaining housekeeping item (if desired in a separately approved step) is promoting `supabase/migrations_proposed/0017_media_public_read_privacy_hardening.sql` to `supabase/migrations/` and reconciling `0017` in `schema_migrations` via `migration repair --status applied 0017 --db-url ...` without re-executing SQL (**REQUIRES HUMAN APPROVAL**).
