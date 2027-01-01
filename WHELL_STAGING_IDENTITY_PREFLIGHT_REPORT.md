# WHELL — Staging Identity Preflight Report

**Project:** `D:\whell-store-updated\whell`  
**Staging Ref:** `obuzcvqfzkgmaicpzzad`  
**Production Ref (Protected):** `gaevrblykunymdothkoi`  
**Date:** 2026-12-29  

---

## Final Verdict

**PASS — STAGING IDENTITY VERIFIED**

All four staging variables are configured in `.env.staging.local`, git-ignored, and verified to target the independent disposable Supabase project `obuzcvqfzkgmaicpzzad` (`db.obuzcvqfzkgmaicpzzad.supabase.co:5432`). Read-only connectivity succeeded and confirmed a fresh, unmigrated remote schema (`0001`–`0014` not yet applied). No schema mutations were performed.

---

## 1. Staging Project Identity
- **Ref:** `obuzcvqfzkgmaicpzzad` (**PASS**)
- **URL:** `https://obuzcvqfzkgmaicpzzad.supabase.co` (**PASS**)

## 2. Environment Configuration Status
- `.env.staging.local`: Present, complete, and git-ignored (**PASS**).
- Production `.env.local`: **Untouched**.

## 3. Project URL Verification
- Hostname `obuzcvqfzkgmaicpzzad.supabase.co` matches staging project ref `obuzcvqfzkgmaicpzzad` (**PASS**).

## 4. Publishable Key Presence
- `HAS_PUB_KEY=true` (present and non-placeholder; value redacted) (**PASS**).

## 5. Database Target Verification
- `DB_HOST=db.obuzcvqfzkgmaicpzzad.supabase.co`, `DB_PORT=5432` (**PASS**).
- `HAS_DB_PLACEHOLDER=false`, `IS_PROD_REF=false` (**PASS**).

## 6. Direct or Pooler Connection Classification
- **Direct Supabase PostgreSQL connection** (`db.obuzcvqfzkgmaicpzzad.supabase.co:5432`).

## 7. Git Ignore Verification
- `git check-ignore -v .env.staging.local` → `.gitignore:5:.env*.local	.env.staging.local` (**PASS**).
- `git status --short` → `.env.staging.local` does not appear; `.env.local` untouched (**PASS**).

## 8. Supabase CLI Version
- `supabase --version` → `2.78.1` (**PASS**).

## 9. Read-Only Database Connectivity Result
- `supabase migration list --db-url ...` exited with code `0` (**PASS**).
- Confirmed remote staging database has `0` applied migrations (`Local` `0001`–`0014` pending on staging), proving it is an independent disposable database separate from production `gaevrblykunymdothkoi`.

## 10. Production Protection Verification
- `supabase --linked`, `supabase db push`, and `supabase/.temp/project-ref` were **not** used or modified.
- Production `gaevrblykunymdothkoi`, migrations `0001`–`0014`, R2, and application code remain untouched.

## 11. Next Step (Awaiting Authorization)
Staging identity is verified. Reply with explicit authorization to begin **Isolated Migration 0015 Testing on `obuzcvqfzkgmaicpzzad`** (reconstruct `0001`–`0014` baseline, capture snapshots, execute `T1`–`T3`, RLS, two-connection category concurrency, visibility, and `public.place_order` checkout tests).
