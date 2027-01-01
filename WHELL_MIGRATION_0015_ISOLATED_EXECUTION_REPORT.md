# WHELL — Migration 0015 Isolated Staging Execution Report

**Project:** `D:\whell-store-updated\whell`  
**Staging Project Ref:** `obuzcvqfzkgmaicpzzad` (`db.obuzcvqfzkgmaicpzzad.supabase.co:5432`)  
**Production Ref (Untouched):** `gaevrblykunymdothkoi`  
**PostgreSQL Version:** `PostgreSQL 17.12 on aarch64-unknown-linux-gnu`  
**Target Migration:** [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql)  
**Date:** 2026-12-29  

---

## Final Deployment-Readiness Verdict

**FAIL — MIGRATION DEFECTS FOUND**

Migration `0015_dynamic_storefront_foundation_final.sql` itself passed **all** SQL/database tests (`T1` rollback, `T2` clean apply, `T3` idempotency, RLS/grants, `T5a`/`T5b` two-connection concurrency, and snapshot diff). However, live staging integration testing uncovered **two real defects** that must be resolved before production preflight:
1. **Application Service Defect (`Phase I` FAIL):** `PRODUCT_SELECT` in [product-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/product-service.ts#L16-L18) omits `visibility` (and other `0015` columns), causing `listPublishedProducts()` to treat `unlisted` products as `public` against live PostgreSQL.
2. **Pre-Existing Checkout RPC Defect (`Phase J` FAIL):** `private.place_order_atomic` (from `0010_harden_place_order_atomic.sql`) uses `pg_catalog.coalesce(...)` instead of SQL `coalesce(...)`, failing in PostgreSQL 17.12 with `SQLSTATE 42883: function pg_catalog.coalesce(text, unknown) does not exist`. *(Note: This is a pre-existing `0010` bug, not introduced by `0015`.)*

---

## 1. Test Summary Matrix

| Phase / Test | Status | Key Evidence |
|---|---|---|
| **Phase A:** Staging identity & connectivity | **PASS** | `db.obuzcvqfzkgmaicpzzad.supabase.co:5432`, PostgreSQL `17.12`, `read committed` ([phase_a_identity.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/phase_a_identity.json)) |
| **Phase B:** Baseline reconstruction (`0001`–`0014`) | **PASS** | `supabase db push --db-url` applied `0001`–`0014`; `0015` excluded |
| **Phase C:** Baseline snapshots | **PASS** | 9 CSVs saved in `WHELL_MIGRATION_0015_TEST_EVIDENCE/baseline/` (`112` cols, `42` constraints, `11` FKs, `29` indexes, `8` triggers, `23` policies, `174` grants, `9` functions) |
| **Phase D (`T1`):** Rollback test | **PASS** | Full `0015` with `ROLLBACK;` left identical baseline counts & `categories = null`, `homepage_sections = null` ([t1_rollback.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/rollback/t1_rollback.json)) |
| **Phase E (`T2`):** Clean apply | **PASS** | Unmodified `0015` committed cleanly; Section 7a/7b/7c passed ([t2_apply.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/migration_apply/t2_apply.json)) |
| **Phase F (`T3`):** Second-run idempotency | **PASS** | Re-running `0015` produced identical counts (`165` cols, `62` constraints, `39` indexes, `12` triggers, `32` policies, `11` functions) ([t3_idempotency.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/idempotency/t3_idempotency.json)) |
| **Phase G:** RLS & permissions (`anon`, `customer`, `staff`, `admin`, `super_admin`) | **PASS** | `anon`/`customer` see only `p_pub`, `p_unl`, `fit-rat`, `sec_vis`, public media; writes & `TRUNCATE` rejected with `42501`; `staff` read-only on hidden/private; `admin`/`super_admin` write succeeds ([rls_results.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/rls/rls_results.json)) |
| **Phase H (`T5a`):** 2-connection `READ COMMITTED` snapshot cycle test | **PASS** | `pid2` (`16294`) blocked on `wait_event: advisory` while `pid1` (`16293`) held `ExclusiveLock`; after `pid1` committed, `pid2` saw fresh state and aborted with `SQLSTATE P0001` (`c_b -> null`, no cycle) ([t5a_snapshot_cycle.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/concurrency/t5a_snapshot_cycle.json)) |
| **Phase H (`T5b`):** Opposite-order multi-statement updates | **PASS** | `pid2` waited on `advisory` lock before row lock; zero `40P01` deadlocks; both committed cleanly ([t5b_opposite_order.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/concurrency/t5b_opposite_order.json)) |
| **Phase I:** Application product visibility | **FAIL** | `listPublishedProducts` returned `["p_pub","p_unl"]` because `PRODUCT_SELECT` in `product-service.ts` omitted `visibility` ([app_visibility.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/visibility/app_visibility.json)) |
| **Phase J (`J1`–`J3`):** Checkout RPC (`public.place_order`) | **FAIL** | Failed with `SQLSTATE 42883: function pg_catalog.coalesce(text, unknown) does not exist` from `0010_harden_place_order_atomic.sql` ([checkout_regression.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/checkout/checkout_regression.json)) |
| **Phase K:** Post-migration snapshot comparison | **PASS** | `+53` columns (`26` added + `categories` + `homepage_sections`), `+10` FKs, `2` replaced CHECKs, `3` replaced SELECT policies, `0` unexpected drift ([snapshot_diff.json](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_TEST_EVIDENCE/regression/snapshot_diff.json)) |

---

## 2. Defects & Recommended Corrections (Before Production Preflight)

1. **Fix `PRODUCT_SELECT` in [product-service.ts](file:///d:/whell-store-updated/whell/src/lib/services/product-service.ts#L16-L18):**
   - Once Migration `0015` is applied, include `visibility` (and `short_description, brand, sale_price, sku, category_id, is_featured, is_new_arrival, is_bestseller, seo_title, seo_description`) in `PRODUCT_SELECT` and/or filter `.neq("visibility", "unlisted")` in `listPublishedProducts()`.
2. **Fix `pg_catalog.coalesce(...)` in `private.place_order_atomic` (Separate Checkout Migration):**
   - In `0010_harden_place_order_atomic.sql` (lines 25 and 60), `pg_catalog.coalesce(p_idempotency_key, '')` and `pg_catalog.coalesce(p_customer_phone, '')` fail on PostgreSQL 17 with `42883` because `COALESCE` is a SQL keyword, not a `pg_catalog` function. Propose a separate migration (`0016` or pre-0015 hotfix) replacing `pg_catalog.coalesce(...)` with `coalesce(...)` (preserving `SET search_path = ''` on all other calls).

---

## 3. Environment & Cleanup Confirmation

- Temporary `pg` client in `%TEMP%\whell-pg-runner` was deleted after Phase K.
- `package.json`, `package-lock.json`, `.env.local`, `supabase/.temp/project-ref`, R2, and production `gaevrblykunymdothkoi` were **never** modified.
