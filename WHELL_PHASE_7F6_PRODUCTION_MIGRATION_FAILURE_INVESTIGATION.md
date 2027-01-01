# WHELL — Phase 7F.6: Production Migration Failure Investigation & Safe Recovery

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase Project:** `gaevrblykunymdothkoi`  
**Staging Supabase Project:** `obuzcvqfzkgmaicpzzad`  
**Date:** 2026-12-29  
**Mode:** Read-Only Production Investigation + Staging Verification (No Production Mutations Executed)

---

## 1. Incident Summary

During a production `supabase db push` targeting `gaevrblykunymdothkoi` with Supabase CLI `2.78.1`:
- `0015_dynamic_storefront_foundation_final.sql` executed and emitted its `NOTICE` diagnostics.
- `0016_checkout_coalesce_fix.sql` failed with:
  `ERROR: cannot insert multiple commands into a prepared statement (SQLSTATE 42601)`
  around `CREATE OR REPLACE FUNCTION private.place_order_atomic(...)` and trailing `COMMIT;`.

---

## 2. Verification Classification

| Check / Item | Classification | Basis |
|---|---|---|
| Production `0015` DDL committed (`categories`, `homepage_sections`, `products.visibility`) | **VERIFIED** | Live read-only PostgREST `GET` against `https://gaevrblykunymdothkoi.supabase.co/rest/v1/` returned HTTP 200 for all three. |
| Production `supabase_migrations.schema_migrations` (`0015` / `0016` rows) | **BLOCKED / NOT VERIFIED** | `$env:PROD_DB_URL` is unset (`False`), and the earlier connection string failed Postgres auth (`SQLSTATE 28P01`). |
| Production `private.place_order_atomic` live `pg_get_functiondef` | **BLOCKED / NOT VERIFIED** | Direct Postgres connection blocked by `SQLSTATE 28P01`. |
| Production `pg_policies` & private `media_assets` rows | **BLOCKED / NOT VERIFIED** | Direct Postgres connection blocked by `SQLSTATE 28P01`. |
| Local migration file integrity (`0015` and `0016` SHA-256) | **VERIFIED** | Both files in `supabase/migrations/` remain untouched with exact expected SHA-256 hashes. |
| CLI version & `0016` `SQLSTATE 42601` root cause | **VERIFIED** | Global `supabase --version` is `2.78.1`; `0016` wraps `CREATE OR REPLACE FUNCTION` in `BEGIN;` ... `COMMIT;` (unlike `0010`). `npx supabase` (`2.111.0`) pushed `0015` + `0016` cleanly on staging. |
| Staging `obuzcvqfzkgmaicpzzad` remediation & `place_order_atomic` | **VERIFIED** | `npx supabase db push --db-url` applied `0015` and `0016`; `schema_migrations` and `pg_get_functiondef` verified on staging. |
| Production remediation (`0016` push / `migration repair`) | **REQUIRES HUMAN APPROVAL** | Blocked pending valid `$env:PROD_DB_URL` read-only inspection and explicit owner approval. |

---

## 3. Production Read-Only Findings (`gaevrblykunymdothkoi`)

### 3.1 Live PostgREST Probe (VERIFIED)
Using `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from `.env.local` (read-only `GET` requests):
- `GET /rest/v1/categories?select=id&limit=1` -> `HTTP 200`, body `[]`
- `GET /rest/v1/homepage_sections?select=id&limit=1` -> `HTTP 200`, body `[]`
- `GET /rest/v1/products?select=id,visibility&limit=1` -> `HTTP 200`, body `[{"id":"fr-01","visibility":"public"}]`
- `GET /rest/v1/products?select=id,status&limit=1` -> `HTTP 200`, body `[{"id":"fr-01","status":"published"}]`

**Conclusion:** Migration `0015_dynamic_storefront_foundation_final.sql` **committed successfully** to `gaevrblykunymdothkoi`.

### 3.2 Direct PostgreSQL Inspection (BLOCKED — `SQLSTATE 28P01`)
- `$env:PROD_DB_URL` is not set in the current environment (`PROD_DB_URL_SET=False`).
- Attempting read-only connection to `db.gaevrblykunymdothkoi.supabase.co:5432` with the previously supplied password returned:
  `FATAL: password authentication failed for user "postgres" (SQLSTATE 28P01)`.
- Consequently, `supabase_migrations.schema_migrations`, live `pg_proc` for `private.place_order_atomic`, `pg_policies`, and non-public `media_assets` could not be queried directly.

---

## 4. Root Cause Analysis (`SQLSTATE 42601` in `0016_checkout_coalesce_fix.sql`)

1. `supabase/migrations/0016_checkout_coalesce_fix.sql` contains three top-level SQL commands:
   - Line 5: `BEGIN;`
   - Lines 7–137: `create or replace function private.place_order_atomic(...) ... $$;`
   - Line 139: `COMMIT;`
2. Global `supabase` CLI is version **`2.78.1`** (verified via `supabase --version`).
3. In Supabase CLI `2.78.1`, `supabase db push` submits multi-statement migration blocks through a prepared-statement / extended-query path that fails with `ERROR: cannot insert multiple commands into a prepared statement (SQLSTATE 42601)` when `BEGIN;`, `CREATE OR REPLACE FUNCTION ... $$;`, and `COMMIT;` are combined.
4. By comparison, `supabase/migrations/0010_harden_place_order_atomic.sql` contains **only** the single `create or replace function private.place_order_atomic(...) ... $$;` statement (no `BEGIN;` / `COMMIT;`), which is why `0001`–`0014` pushed cleanly.
5. Testing `npx supabase` (`2.111.0`) against staging `obuzcvqfzkgmaicpzzad` succeeded cleanly (`Finished supabase db push.`), confirming the issue is specific to CLI `2.78.1` handling of `BEGIN; ... $$; COMMIT;` in `0016`.

---

## 5. Production Impact Assessment

- **Storefront / Schema (`0015`):** `0015` is live and committed on `gaevrblykunymdothkoi` (`categories`, `homepage_sections`, `products.visibility` confirmed via PostgREST).
- **Checkout (`0016`):** `0016` failed with `SQLSTATE 42601` before committing. Because `0016` is a `CREATE OR REPLACE FUNCTION` wrapped in `BEGIN; ... COMMIT;`, a `42601` failure leaves the prior `0010` definition of `private.place_order_atomic` intact (unconfirmed directly due to `28P01`). Note that `0016` only fixes `COALESCE` / `search_path` handling in `private.place_order_atomic`; until `0016` is applied, the pre-0016 `0010` behavior remains active.
- **Migration History:** Whether `0015` was recorded in `supabase_migrations.schema_migrations` before `0016` failed is **NOT VERIFIED** due to `28P01`.

---

## 6. Staging Validation (`obuzcvqfzkgmaicpzzad`)

- Verified staging project ref `obuzcvqfzkgmaicpzzad` (`db.obuzcvqfzkgmaicpzzad.supabase.co:5432`) had `0001`–`0014` applied and `0015`–`0016` pending.
- Executed `npx supabase db push --db-url` (CLI `2.111.0`) against staging:
  - `0015_dynamic_storefront_foundation_final.sql` applied.
  - `0016_checkout_coalesce_fix.sql` applied.
  - Output: `Finished supabase db push.` (exit code 0).
- Verified via `pg` on staging:
  - `supabase_migrations.schema_migrations` lists `0013`, `0014`, `0015`, `0016`.
  - `pg_get_functiondef` for `private.place_order_atomic` returns `3926` chars with the `0016` `coalesce` / `pg_catalog.btrim` logic.

---

## 7. Local Repository & Artifact Preservation

- `supabase/migrations/0015_dynamic_storefront_foundation_final.sql`: SHA-256 `4DE1D5D40FD02E80FFB17D9169F9D2A90573078CD52771AE37615C80BD7B63F6` (preserved untouched).
- `supabase/migrations/0016_checkout_coalesce_fix.sql`: SHA-256 `4A7C1B7E8C706209D2C90BBB044A24D86284219F1A57A270CF8712C9EC1AEA85` (preserved untouched).
- All modified and untracked working-tree files preserved.
- Temporary `%TEMP%\whell-pg-runner` directory cleaned up.

---

## 8. Safe Remediation Plan (REQUIRES HUMAN APPROVAL)

Do **not** execute any of the following without explicit owner approval and a valid `$env:PROD_DB_URL`:

1. **Read-Only Production DB Verification (First):**
   - Set `$env:PROD_DB_URL` in the shell (with the current valid production Postgres password).
   - Run `npx supabase migration list --db-url "$env:PROD_DB_URL"` and read-only `SELECT pg_get_functiondef(...)` for `private.place_order_atomic` to confirm whether `0015` is in `schema_migrations` and confirm `private.place_order_atomic` is still on `0010`.
2. **If `0015` is missing from `schema_migrations`:**
   - Because `0015` DDL is already committed, run `supabase migration repair --status applied 0015 --db-url "$env:PROD_DB_URL"` (do **not** re-run `0015` SQL).
3. **Apply `0016_checkout_coalesce_fix.sql` safely:**
   - **Option A (CLI `2.111.0+`):** Run `npx supabase db push --db-url "$env:PROD_DB_URL"` (after confirming `0015` is recorded as applied).
   - **Option B (Make `0016` compatible with CLI `2.78.1`):** Remove `BEGIN;` (line 5) and `COMMIT;` (line 139) from `0016_checkout_coalesce_fix.sql` so it is a single `CREATE OR REPLACE FUNCTION ... $$;` statement (matching `0010_harden_place_order_atomic.sql`), re-verify SHA-256, and push.
   - **Option C (Dashboard SQL Editor):** Execute `0016` in Supabase Dashboard SQL Editor for `gaevrblykunymdothkoi` and run `migration repair --status applied 0016 --db-url "$env:PROD_DB_URL"`.
4. **Post-Remediation Verification:**
   - Verify `schema_migrations` shows `0001`–`0016` applied.
   - Verify `pg_get_functiondef` for `private.place_order_atomic` matches `0016`.

---

## 9. Safety & Compliance

- Zero production DDL/DML mutations executed.
- Zero `supabase --linked` commands executed.
- Zero secrets, passwords, or connection strings written to files or logs.
- No application deployment or Cloudflare R2 changes performed.
