# WHELL — Staging Migration & Test Runbook (`whell-staging-0015`)

**Target:** Disposable Supabase project (`whell-staging-0015` — **never** `gaevrblykunymdothkoi`)  
**Migration:** [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql)  

---

## Step 1 — Verify Non-Production Target
```powershell
.\scripts\run-staging-migration-0015.ps1 -DryRun
```
Confirm `STAGING_SUPABASE_PROJECT_REF` != `gaevrblykunymdothkoi`.

## Step 2 — Reconstruct Baseline (`0001`–`0014`)
Apply `supabase/migrations/0001_*.sql` through `0014_*.sql` in numeric order against `STAGING_DB_URL` (via Supabase SQL Editor for `whell-staging-0015` or `supabase db push --db-url "$STAGING_DB_URL"`).

## Step 3 — Capture Pre-0015 Baseline Snapshots
Run the 5 catalog queries from Section 1 of [WHELL_MIGRATION_0015_ISOLATED_TEST_PLAN.md](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_ISOLATED_TEST_PLAN.md) and save to `WHELL_MIGRATION_0015_TEST_EVIDENCE/`.

## Step 4 — Execute Rollback, Clean Apply & Second-Run Idempotency (`T1`–`T3`)
1. **T1 (Rollback):** Run `0015` with `ROLLBACK;` instead of `COMMIT;` → verify zero partial tables/columns.
2. **T2 (Clean Apply):** Execute `0015_dynamic_storefront_foundation_final.sql` → capture post-migration baseline diff (26 columns, 10 FKs, CHECKs).
3. **T3 (Second Run):** Re-execute `0015_dynamic_storefront_foundation_final.sql` → confirm clean exit `0`.

## Step 5 — Execute RLS, Concurrency, Visibility & Checkout Tests
Run Sections 3, 4, 5 (`T5a`, `T5b` with two independent connections), and 6 (`public.place_order` with `p_is_demo = true/false`) from [WHELL_MIGRATION_0015_ISOLATED_TEST_PLAN.md](file:///d:/whell-store-updated/whell/WHELL_MIGRATION_0015_ISOLATED_TEST_PLAN.md).

## Step 6 — Destroy Disposable Staging Project
Delete `whell-staging-0015` in Supabase Dashboard and remove `.env.staging.local`.
