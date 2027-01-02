# WHELL Phase 8C.14 — Production Razorpay Test Mode Rollout Report

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase Project:** `gaevrblykunymdothkoi`  
**Netlify Site:** `stepwhell.netlify.app`  
**Date:** 2027-01-02  
**Final Rollout Verdict:** **`BLOCKED AT PREFLIGHT — MISSING CREDENTIALS & NETLIFY AUTH`**

---

## 1. Preflight Verification Results

| Check | Status | Evidence |
|---|---|---|
| Migration 0018.1 SHA-256 | **PASS** | `2F954556BE20C1D58AE616194FE297226AB8C18E5612805BAB21CE0B628004CC` (`HASH_MATCH=True`) |
| Production DB Baseline (`0001`–`0017`, `0018` absent) | **PASS (Phase 8C.13)** | Verified via owner SQL Editor results (`is_demo_false_count = 0`, `pg_depend` = 0 rows) |
| Git Baseline | **PASS** | `HEAD` = `1d08768`; Phase 8C files local in working tree |
| `$env:PROD_DB_URL` in Shell | **BLOCKED** | `PROD_DB_URL_SET=False` |
| Netlify CLI Authentication | **BLOCKED** | `netlify status` -> `Not logged in. Please log in to see project status.` |
| Required Server Env Vars (`SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_MODE`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`) | **BLOCKED** | All `False` in shell and absent from `.env.local` |

---

## 2. Migration Execution Result

- **Not Executed** (`supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` remains unapplied in `migrations_proposed/`).
- Stopped per Mandatory Preflight / Stop Conditions due to missing `$env:PROD_DB_URL`, missing Netlify CLI auth, and missing Razorpay test/service-role credentials.

---

## 3. Required Server-Side Environment Variables (Names Only — Never `NEXT_PUBLIC_`)

Verified from `src/lib/payments/razorpay.ts` and `src/lib/supabase/service.ts`:
1. `SUPABASE_SERVICE_ROLE_KEY` (from Supabase Dashboard -> Project Settings -> API)
2. `RAZORPAY_MODE=test`
3. `RAZORPAY_KEY_ID=rzp_test_...` (enforced by `/^rzp_test_[A-Za-z0-9]{8,40}$/`)
4. `RAZORPAY_KEY_SECRET` (Razorpay Test Key Secret)
5. `RAZORPAY_WEBHOOK_SECRET` (Razorpay Webhook Secret for `https://stepwhell.netlify.app/api/webhooks/razorpay`)
6. `PAYMENT_EXPIRY_CRON_SECRET` (optional; only needed when activating `/api/internal/payments/expire-test-orders`)

---

## 4. Remaining Risks

1. Isolated PostgreSQL two-connection concurrency tests (`tests/db/run-0018-integration.mjs`) remain **BLOCKED** locally.
2. Production backup/PITR remains **unverified** (`pitr_enabled: false`, `backups: []` per Phase 8C.5).

---

## 5. Exact Steps to Unblock & Execute Rollout

1. **Apply Migration `0018.1` (`gaevrblykunymdothkoi`):**
   - Either set `$env:PROD_DB_URL` locally and promote+push `0018_razorpay_test_mode_payments.sql`, **or** run the exact contents of `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` in the Supabase SQL Editor (and record `0018` in `schema_migrations`).
2. **Configure Netlify Environment Variables (`stepwhell.netlify.app` -> Site configuration -> Environment variables):**
   - Add `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID` (`rzp_test_...`), `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` (server-side / secret scope only).
3. **Configure Razorpay Test Webhook:**
   - In Razorpay Dashboard (**Test Mode**), add webhook URL `https://stepwhell.netlify.app/api/webhooks/razorpay` for `payment.captured`, `order.paid`, and `payment.failed`.
4. **Commit, Push & Deploy Phase 8C App Code** (or run `netlify login` to deploy via CLI).
5. **Run Post-Deployment Smoke & Test-Mode Verification** once deployed.
