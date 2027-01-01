# WHELL — Phase 7F: Dependency-Aware Rollback & Recovery Plan (`gaevrblykunymdothkoi`)

**Date:** 2026-12-29  
**Core Principle:** Reversing a migration via DDL is **not** equivalent to restoring a previous database state once post-deploy writes occur. PITR / backup restoration is not instantaneous and incurs downtime.

---

## 1. Pre-Deployment Backup & Snapshot Requirements

1. Complete the Owner Backup / PITR Verification Gate in [WHELL_PHASE_7F_FINAL_APPROVAL_CHECKLIST.md](file:///d:/whell-store-updated/whell/WHELL_PHASE_7F_FINAL_APPROVAL_CHECKLIST.md) (`PENDING`).
2. Export pre-deployment snapshots of `schema_migrations`, `pg_constraint`, `pg_policies`, `pg_proc`, and `information_schema.columns`.

---

## 2. Dependency-Aware Recovery Scenarios

### Scenario A — Migration `0015` or `0016` Fails Before `COMMIT`
- **Atomicity Analysis (Conditional):** `0015_dynamic_storefront_foundation_final.sql` and `0016_checkout_coalesce_fix.sql` are wrapped in `BEGIN; ... COMMIT;` and contain transactional DDL/DML statements (no `CONCURRENTLY`, no `VACUUM`, no `ALTER TYPE ... ADD VALUE`). Subject to PostgreSQL transactional DDL semantics and clean single-transaction execution, an unhandled failure before `COMMIT` rolls back schema changes made inside that transaction.
- **Evidence Distinction:** Staging `T1` (`obuzcvqfzkgmaicpzzad`, `PostgreSQL 17.12`) demonstrated clean rollback of `0015`; this supports expected behavior but does not eliminate the need to verify `schema_migrations` and `pg_catalog` on production if an operator error or partial multi-statement run occurs outside a single transaction.
- **Recovery Action:** Stop immediately, inspect `schema_migrations` / `pg_catalog` for any partial state, do not deploy the Next.js app, and diagnose the error.

### Scenario B — Application Deployment Fails After `0015` + `0016` Commit
- **Preferred Recovery:** **Application Rollback** — revert the Next.js deployment to the prior release immediately.
- Because `0015` is additive (preserving `products.id`, `products.price`, `products.category`, `product_variants`) and `0016` fixes `place_order_atomic` with identical signatures, the prior app release remains compatible without touching the database.

### Scenario C — Functional Defect Discovered in `0015` Policies or `0016` Checkout Post-Deploy
- **Preferred Recovery:** **Forward-Fix SQL** (e.g., `CREATE OR REPLACE FUNCTION`, `DROP POLICY / CREATE POLICY`) rather than destructive `DROP TABLE` / `DROP COLUMN` commands.
- **Never** re-apply `0010_harden_place_order_atomic.sql` (it contains the broken `pg_catalog.coalesce` bug).

### Scenario D — Severe Data / Schema Corruption Requiring State Restoration
- **Recovery:** **Supabase Backup / PITR Restoration** to the verified pre-deployment restore point (accepting restoration downtime and replay/loss of post-restore-point writes).
