# WHELL — Phase 7F: Production Deployment Runbook (`gaevrblykunymdothkoi`)

**Project:** `D:\whell-store-updated\whell`  
**Target Production Ref:** `gaevrblykunymdothkoi` (DO NOT EXECUTE WITHOUT EXPLICIT EXPLICIT HUMAN APPROVAL)  
**Staging Reference (Validated):** `obuzcvqfzkgmaicpzzad` (`PostgreSQL 17.12`)  
**Date:** 2026-12-29  

> **Technical readiness does not equal production deployment authorization.** No commands in this runbook have been executed against `gaevrblykunymdothkoi`.

---

## 1. Deployment Ordering & Application Coordination

**Sequence: Database-First**
1. **Migration `0015`:** [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql)
2. **Migration `0016`:** [0016_checkout_coalesce_fix.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0016_checkout_coalesce_fix.sql)
3. **Migration `0017` (Already Manually Applied in Production — Do Not Re-Execute):** [0017_media_public_read_privacy_hardening.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0017_media_public_read_privacy_hardening.sql)
4. **Next.js Application Deployment (`main`):** Deploy **after** `0015` and `0016` succeed (`PRODUCT_SELECT` in [product-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/product-service.ts#L16-L17) requires `0015` columns).

---

## 2. Migration 0017 History Reconciliation (Safe Process)

- **Local Active Migrations (`supabase/migrations/`):** `0001_unified_auth_rbac.sql` through `0014_harden_media_assets_and_private_privileges.sql` (versions `0001`–`0014`).
- **Remote Production History (`gaevrblykunymdothkoi`):** `0001`–`0014` (owner SQL Editor evidence).
- **Expected New Version Identifiers:** `0015`, `0016`, `0017`.
- **Verified Production Evidence for `0017`:** `media_public_active_read` (`{anon,authenticated}`, `SELECT`) already has `qual = ((status = 'active'::text) AND (is_public = true) AND (category <> ALL (ARRAY['admin'::text, 'temporary'::text])))`.
- **What `supabase migration repair --status applied 0017` Does:** Inserts version `0017` into `supabase_migrations.schema_migrations` **without executing** any SQL from `0017`.
- **Exact File-Promotion & Reconciliation Sequence (Never Use `--linked`):**
  1. Promote **only** `0015` and `0016` into `supabase/migrations/` first (keep `0017` in `supabase/migrations_proposed/`).
  2. Apply `0015` and `0016` against `db.gaevrblykunymdothkoi.supabase.co` via explicit `--db-url "$PROD_DB_URL"` (or SQL Editor) and independently verify both succeeded (`pg_constraint`, `pg_proc`, `schema_migrations`).
  3. **Only after** `0015` and `0016` are verified applied, promote canonical [0017_media_public_read_privacy_hardening.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0017_media_public_read_privacy_hardening.sql) into `supabase/migrations/`.
  4. Pass **only** `0017` (never `0015` or `0016`) to `supabase migration repair` so `0015` and `0016` are never falsely marked applied without execution, and `0017`'s SQL is not re-executed:
     ```powershell
     # Run ONLY after 0015 and 0016 are verified applied on gaevrblykunymdothkoi:
     supabase migration repair --status applied 0017 --db-url "$PROD_DB_URL"
     supabase migration list --db-url "$PROD_DB_URL"
     ```
  5. Confirm `supabase migration list --db-url "$PROD_DB_URL"` shows `0001`–`0017` synchronized locally and remotely.

---

## 3. Future Production Execution Procedure (DO NOT RUN NOW)

1. **Backup / PITR Gate:** Complete owner verification in [WHELL_PHASE_7F_FINAL_APPROVAL_CHECKLIST.md](file:///d:/whell-store-updated/whell/WHELL_PHASE_7F_FINAL_APPROVAL_CHECKLIST.md) (`PENDING`).
2. **Pre-Flight Identity & Session-Scoped Timeouts:**
   - **Important:** Because Supabase SQL Editor requests do not guarantee a shared persistent session across separate runs, set timeouts **inside the same `BEGIN; ... COMMIT;` transaction block** using `SET LOCAL`:
     ```sql
     SET LOCAL lock_timeout = '5s';
     SET LOCAL statement_timeout = '30s';
     ```
   - **Assessment:** `30s` `statement_timeout` is appropriate and conservative for `0015` (adds columns/tables to 4-row `products` and 6-row `media_assets`) and `0016` (`CREATE OR REPLACE FUNCTION`), while `5s` `lock_timeout` prevents long `ACCESS EXCLUSIVE` lock queues on live traffic.
3. **Capture Pre-Deploy Snapshots:** `schema_migrations`, `pg_constraint`, `pg_policies`, `pg_proc`, `information_schema.columns`.
4. **Apply `0015` then `0016` (`REQUIRES HUMAN APPROVAL`):** Abort immediately if `lock_timeout` triggers or Section 7 raises an exception.
5. **Reconcile `0017` History:** Record `0017` as `applied` without re-executing SQL.
6. **Deploy Next.js App & Verify:** Verify `/`, `/shop`, `/collections/fit-rat`, `/products/fit-rat-01`, `/sitemap.xml`, `/api/media/public/[id]`, and `public.place_order`.
