# WHELL — Phase 7F.3: Exact Migration Artifact Revalidation Report

**Project:** `D:\whell-store-updated\whell`  
**Staging Project Ref:** `obuzcvqfzkgmaicpzzad` (`PostgreSQL 17.12 on aarch64-unknown-linux-gnu`)  
**Production Ref (Untouched):** `gaevrblykunymdothkoi`  
**Date:** 2026-12-29  

---

## Final Verdict

**PASS — EXACT FILES REVALIDATED**

*(Production `gaevrblykunymdothkoi` remains untouched; no migrations were promoted or deployed.)*

---

## 1. Exact Migration Fingerprints (Task 1)

| Migration File | Size (bytes) | Actual SHA-256 | Expected Match |
|---|---|---|---|
| [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql) | `23,955` | `4DE1D5D40FD02E80FFB17D9169F9D2A90573078CD52771AE37615C80BD7B63F6` | **PASS (Exact)** |
| [0016_checkout_coalesce_fix.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0016_checkout_coalesce_fix.sql) | `4,237` | `4A7C1B7E8C706209D2C90BBB044A24D86284219F1A57A270CF8712C9EC1AEA85` | **PASS (Exact)** |

---

## 2. Staging State & Non-Destructive Revalidation (Task 2)

- **Staging Identity:** `current_database = postgres`, `current_user = postgres`, `port = 5432`, `transaction_isolation = read committed`, `PostgreSQL 17.12`.
- **Migration History:** `0001`–`0014` recorded in `supabase_migrations.schema_migrations`; staging was **not** reset and existing staging data (`products: 9`, `categories: 3`, `orders: 3`) was preserved.

---

## 3. Exact Migration 0015 Revalidation (Task 3)

- Executed exact `0015_dynamic_storefront_foundation_final.sql` (`4DE1D5...63F6`) cleanly (idempotent re-apply + Section 7 verification passed):
  - `cols = 165`, `fks = 21`, `triggers = 12`, `policies = 32`.
- **Two-Connection Concurrency Test (`rv_a` / `rv_b`):** Second connection aborted cycle with `SQLSTATE P0001: Category hierarchy cycle or max depth (16 levels) exceeded for category rv_b.` (**PASS**).

---

## 4. Exact Migration 0016 Revalidation (Task 4)

- Executed exact `0016_checkout_coalesce_fix.sql` (`4A7C1B...EA85`) cleanly:
  - `private.place_order_atomic`: `no_pg_catalog_coalesce = true`, `owner = postgres`, `prosecdef = true`, `proconfig = ["search_path=\"\""]`, `proacl = {postgres=X/postgres}`.
  - `public.place_order`: `owner = postgres`, `prosecdef = true`, `proconfig = ["search_path=\"\""]`, `proacl = {postgres=X/postgres,authenticated=X/postgres}`.
- **Transaction-Safe Checkout Verification (`BEGIN; ... ROLLBACK;`):**
  - `chk1` (`p_pub`, `qty = 1`): `subtotal = 7999`, `duplicate = false` (**PASS**).
  - `chkDup` (same idempotency key `rv-idem-1`): `duplicate = true`, same `order_id` (**PASS**).
  - `chkLow` (`qty = 5` > available stock): `SQLSTATE P0001: Insufficient stock for Public Shoe (UK 8)` (**PASS**).

---

## 5. Evidence Artifact

- Full JSON output saved to [phase_7f3_revalidation.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/final/phase_7f3_revalidation.json).
- Temporary `%TEMP%\whell-pg-runner` cleaned up.
