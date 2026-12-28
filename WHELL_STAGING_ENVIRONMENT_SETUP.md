# WHELL — Disposable Staging Environment Setup (`whell-staging-0015`)

**Project:** `D:\whell-store-updated\whell`  
**Production Ref (Protected):** `gaevrblykunymdothkoi`  
**Proposed Staging Name:** `whell-staging-0015`  
**Date:** 2026-12-29  

---

## 1. Migration & CLI Structure Verified

- `supabase/migrations/` contains `0001` through `0014` in exact sequential order:
  - `0001_unified_auth_rbac.sql` → `0014_harden_media_assets_and_private_privileges.sql`
- `supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql` holds the proposed Migration `0015` (kept separate from `supabase/migrations/` so `supabase db push` cannot accidentally pick it up).
- `supabase/.temp/project-ref` is currently linked to `gaevrblykunymdothkoi` (**production**).

---

## 2. Separate Staging Configuration (Zero Production Overlap)

- **Production `.env.local`:** Remains completely unchanged.
- **Staging template:** [.env.staging.example](file:///d:/whell-store-updated/whell/.env.staging.example) — copy to `.env.staging.local` (automatically git-ignored by `.gitignore`'s `.env*.local` rule).
- **Guardrail script:** [run-staging-migration-0015.ps1](file:///d:/whell-store-updated/whell/scripts/run-staging-migration-0015.ps1) rejects any execution if `gaevrblykunymdothkoi` appears in `STAGING_SUPABASE_PROJECT_REF`, `STAGING_SUPABASE_URL`, or `STAGING_DB_URL`, and never uses `--linked`.

---

## 3. Creating & Connecting the Disposable Project

1. In Supabase Dashboard, create a **new disposable project** named `whell-staging-0015` (note its new `<STAGING_REF>`, distinct from `gaevrblykunymdothkoi`).
2. Copy `.env.staging.example` to `.env.staging.local` and populate `STAGING_SUPABASE_PROJECT_REF`, `STAGING_SUPABASE_URL`, `STAGING_SUPABASE_PUBLISHABLE_KEY`, and `STAGING_DB_URL`.
3. Run `.\scripts\run-staging-migration-0015.ps1 -DryRun` to verify isolation before any database command.

---

## 4. Destroy / Reset After Testing

- **Reset staging:** Drop & recreate `public` / `private` schemas or pause/reset in Supabase Dashboard (`whell-staging-0015` → Project Settings → General → Delete project).
- **Local cleanup:** Delete `.env.staging.local` after capturing sanitized evidence in `WHELL_MIGRATION_0015_TEST_EVIDENCE/`. Production `.env.local` and `gaevrblykunymdothkoi` remain untouched.
