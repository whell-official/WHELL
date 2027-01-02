# WHELL — Phase 8C.3: Critical Forensic Verification Master Audit Report

**Project:** `D:\whell-store-updated\whell`  
**Audit Date:** 2027-01-02  
**Audit Mode:** Strictly Read-Only Forensic Verification (No source code, SQL, `.env*`, database, R2, or Git state modified)  
**Target Migration:** `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` (629 lines, unapplied)  
**Prior Report Audited:** `docs/payments/PHASE_8C_2_CRITICAL_REMEDIATION_REPORT.md`

---

## 1. Executive Summary

- **Final Verdict:** **`BLOCKED — REMEDIATION REQUIRED`**
- **Database Concurrency Status:** **`BLOCKED — REAL DATABASE VALIDATION REQUIRED`** (Migration `0018` has not been executed against PostgreSQL/staging; mocked unit tests do not test PostgreSQL row locks, snapshots, or `SKIP LOCKED`).
- **Key Blockers Found:**
  1. **Critical (`0018` Function Overload & Missing Grants):** `0018_razorpay_test_mode_payments.sql` adds a 9th parameter (`p_payment_mode text default null`) to `public.place_order` and a 10th parameter to `private.place_order_atomic` **without dropping** the existing 8-arg `public.place_order` (`0011`) and 9-arg `private.place_order_atomic` (`0016`), and **without** `GRANT EXECUTE ON FUNCTION public.place_order(...) TO authenticated`. Calling `public.place_order` with 8 arguments (as `src/app/api/orders/route.ts` lines 113–126 does for demo orders) will be **ambiguous (`SQLSTATE 42725`)** in PostgreSQL, and 9-arg calls have no `authenticated` execute grant.
  2. **High (`serviceDb.schema("private").rpc(...)` PostgREST Exposure):** `src/lib/payments/payment-transitions.ts` and `src/lib/payments/expire-orders.ts` invoke `private.transition_razorpay_test_payment` and `private.expire_abandoned_test_orders` via `serviceDb.schema("private").rpc(...)`. In standard Supabase projects, PostgREST only exposes `public` and `graphql_public` by default (`PGRST106` error unless `private` is manually exposed in Supabase API settings).
  3. **High (Stale-Worker Webhook Lease Overwrite):** `src/app/api/webhooks/razorpay/route.ts` uses a 30-second `locked_until` lease without a unique fencing token or compare-and-set (`WHERE locked_until = ... AND status = 'processing'`) on `markProcessed()` / `markFailed()`, allowing a stalled worker to overwrite a newer worker's `processed` state back to `failed`.
  4. **Medium (Unwired Expiry & Destructive Rollback):** `expireAbandonedTestOrders()` in `src/lib/payments/expire-orders.ts` has no API route, cron, or worker caller yet; and `0018` rollback instructions drop `payment_attempts` and `payment_webhook_events` tables (destructive to audit/payment history).

---

## 2. Scope & Methodology

This audit inspected the actual proposed SQL migration, TypeScript backend routes/libraries, admin analytics/dashboard modules, and existing migrations `0001`–`0017`:
- `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` (lines 1–629)
- `supabase/migrations/*.sql` (scans for `public.orders`, `is_demo`, `payment_status`, `place_order`, `update_order_status`)
- `src/app/api/orders/route.ts` (lines 110–135)
- `src/app/api/webhooks/razorpay/route.ts` (lines 1–185)
- `src/lib/payments/payment-transitions.ts` (lines 1–194)
- `src/lib/payments/expire-orders.ts` (lines 1–27)
- `src/components/admin/pages/Dashboard.tsx` (lines 1–60), `src/components/admin/pages/Intelligence.tsx` (lines 1–55), `src/lib/admin/analytics.ts` (lines 1–60)

Every finding below explicitly distinguishes **Verified in Code** from **Inferred / Requires Live PostgreSQL Execution**.

---

## 3. Audit Area 1 — Atomic Payment & Cancellation Serialization

**Status:** **FAIL (Code-level blockers in `0018` + `schema("private")` RPC; Concurrency itself `BLOCKED — REAL DATABASE VALIDATION REQUIRED`)**

### Findings
1. **[CRITICAL] `public.place_order` & `private.place_order_atomic` Overload Ambiguity + Missing `GRANT EXECUTE`**
   - **File:** `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` (lines 117–279), `src/app/api/orders/route.ts` (lines 113–126)
   - **Observed Behavior:** `0018` defines `private.place_order_atomic` with 10 parameters (adding `p_payment_mode text default null` at line 127) and `public.place_order` with 9 parameters (adding `p_payment_mode text default null` at line 256). It does **not** `DROP FUNCTION IF EXISTS` the prior 9-arg `private.place_order_atomic` (`0016`) or 8-arg `public.place_order` (`0011`), nor does it execute `GRANT EXECUTE ON FUNCTION public.place_order(...) TO authenticated`.
   - **Impact:** In `src/app/api/orders/route.ts` (lines 113–126), when `useRazorpayTest` is `false`, `p_payment_mode` is omitted (8 arguments passed). PostgreSQL cannot disambiguate between the 8-arg function and the 9-arg function with `DEFAULT NULL` (`SQLSTATE 42725: function public.place_order(...) is not unique`). Even when 9 arguments are passed, `authenticated` has no `EXECUTE` grant on the new 9-arg signature.
   - **Status:** Verified in code.

2. **[HIGH] `serviceDb.schema("private").rpc(...)` PostgREST Schema Exposure Blocker**
   - **File:** `src/lib/payments/payment-transitions.ts`, `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` (lines 369, 540–541)
   - **Observed Behavior:** `transition_razorpay_test_payment` is created in schema `private` and called via `serviceDb.schema("private").rpc("transition_razorpay_test_payment", ...)` in `payment-transitions.ts`.
   - **Impact:** Supabase PostgREST exposes only `public` and `graphql_public` by default. Unless `private` is manually added to Exposed Schemas in Supabase API settings (which is not part of `0018`), every RPC call returns `PGRST106` and falls back to the non-atomic TypeScript fallback in `payment-transitions.ts`.
   - **Status:** Verified in code (fallback presence confirms non-atomic path can be hit).

3. **Lock Ordering Analysis (`public.orders` → `public.payment_attempts` → `public.product_variants`)**
   - `public.update_order_status` (`0018` lines 282–366):
     - Locks `public.orders` `FOR UPDATE` (line 298).
     - Checks `EXISTS (SELECT 1 FROM public.payment_attempts WHERE order_id = v_order.id AND status = 'captured' FOR UPDATE)` (lines 322–326), then updates non-captured attempts (line 328).
     - Restores `public.product_variants` stock (lines 339–346).
   - `private.transition_razorpay_test_payment` (`0018` lines 369–538):
     - Reads `v_order_id` without lock first (line 385), then locks `public.orders` `FOR UPDATE` (line 394), then locks `public.payment_attempts` `FOR UPDATE` (line 402).
   - **Assessment:** Lock hierarchy order (`orders` → `payment_attempts` → `product_variants`) is consistent across `update_order_status`, `transition_razorpay_test_payment`, and `expire_abandoned_test_orders`. However, Scenario A/B race behavior under `READ COMMITTED` cannot be certified without real two-connection PostgreSQL execution.

---

## 4. Audit Area 2 — Webhook Lease Recovery & Idempotency

**Status:** **FAIL**

### Findings
1. **[HIGH] Stale-Worker Race / Missing Lease Fencing Token in Webhook Processing**
   - **File:** `src/app/api/webhooks/razorpay/route.ts` (lines 1–185)
   - **Observed Behavior:** Webhook ingestion acquires a 30-second `locked_until` lease on `public.payment_webhook_events`, but `markProcessed()` and `markFailed()` update `WHERE event_id = eventId` **without** checking a unique lease/fencing token or matching `locked_until` and `status = 'processing'`.
   - **Failure Scenario:**
     1. Worker A claims `event_id = E1` (`attempt_count = 1`, `locked_until = T0 + 30s`) and stalls >30s.
     2. Worker B sees `locked_until < now()`, reclaims `E1` (`attempt_count = 2`), applies payment transition, and calls `markProcessed(E1)` (`status = 'processed'`).
     3. Worker A wakes up, encounters an error (or completes late), and calls `markFailed(E1)` unconditionally `WHERE event_id = E1` — **overwriting Worker B's `processed` state back to `failed`**.
   - **Required Fix:** Generate a per-claim `lease_token` (UUID) or compare-and-set on `(event_id, status = 'processing', locked_until = expected_locked_until)` on both `markProcessed` and `markFailed`.
   - **Status:** Verified in code.

2. **Signature Verification & Replay Safety**
   - Raw request body (`await req.text()`) is verified via HMAC-SHA256 against `RAZORPAY_WEBHOOK_SECRET` before database mutation.
   - `payment_webhook_events` has `event_id text primary key` (`0018` line 66) with RLS enabled and zero public/authenticated policies (`service_role` only, lines 107–114).
   - **Status:** Verified in code.

---

## 5. Audit Area 3 — Financial Isolation Matrix

**Status:** **PASS (With Scope Caveat)**

| Layer / File | Data Source | Isolates `razorpay_test`? | Evidence |
|---|---|---|---|
| `supabase/migrations/0001`–`0017` | PostgreSQL schema | N/A (No GMV/settlement SQL views) | Full scan of `supabase/migrations/*.sql`: no SQL views, materialized views, partner settlement, GST, TCS, TDS, or GMV/revenue RPCs exist. |
| `supabase/migrations_proposed/0018` (lines 9–24) | `public.orders` | **YES** | Adds `payment_mode text not null default 'demo'` constrained to `('demo', 'razorpay_test', 'live')` with index `idx_orders_payment_mode_created_at`. |
| `src/components/admin/pages/Dashboard.tsx` (lines 1–60) | `useAppStore()` (`localStorage`) | N/A (Local seed store) | Uses `useAppStore()` client-side demo state, not live `public.orders`. |
| `src/components/admin/pages/Intelligence.tsx` (lines 1–55) | `useAppStore()` (`localStorage`) | N/A (Local seed store) | Uses `useAppStore()` client-side demo state, not live `public.orders`. |
| `src/lib/admin/analytics.ts` (lines 1–60) | `DBState` (`localStorage`) | N/A (Local seed store) | `computeKPIs()` operates on `DBState.orders` in-memory demo store. |

**Note:** When future live SQL/server-side GMV, settlement, or tax reporting queries are introduced against `public.orders`, they **must** filter `WHERE payment_mode = 'live'` (never relying solely on `is_demo = false`, since `razorpay_test` orders also set `is_demo = false`).

---

## 6. Audit Area 4 — Abandoned Order Expiry & Inventory Safety

**Status:** **FAIL (Unwired Execution + PostgREST `private` Schema Blocker)**

### Findings
1. **[MEDIUM] `expire_abandoned_test_orders` Has No Caller / Scheduled Runner**
   - **File:** `src/lib/payments/expire-orders.ts` (lines 1–27)
   - **Observed Behavior:** Repository-wide search confirms `expireAbandonedTestOrders` / `expire_abandoned_test_orders` is defined in `src/lib/payments/expire-orders.ts` and `0018` (lines 546–625), but is **never imported or called** by any API route, Netlify scheduled function, or cron job.
   - **Impact:** Unpaid `razorpay_test` orders with `expires_at < now()` will hold reserved `product_variants.stock` indefinitely until a scheduled trigger or endpoint is wired up.
   - **Status:** Verified in code.

2. **[HIGH] `serviceDb.schema("private").rpc("expire_abandoned_test_orders", ...)` PostgREST Blocker**
   - **File:** `src/lib/payments/expire-orders.ts` (lines 1–27)
   - **Observed Behavior:** Same PostgREST `private` schema exposure issue as Audit Area 1 (`PGRST106` unless `private` is exposed or a `service_role`-restricted `public` wrapper is provided).
   - **Status:** Verified in code.

3. **Expiry SQL Logic Assessment (`0018` lines 546–625)**
   - Uses `FOR UPDATE OF o SKIP LOCKED` (line 568), checks `payment_attempts.status IN ('authorized', 'captured') FOR UPDATE` (lines 570–574), marks open attempts `'expired'`, restores `product_variants.stock`, sets `orders.status = 'cancelled'`, and logs `ORDER_EXPIRED_UNPAID`.
   - Consistent lock ordering (`orders` → `payment_attempts` → `product_variants`).
   - **Status:** Verified in code; runtime behavior requires live PostgreSQL test.

---

## 7. Audit Area 5 — Migration `0018` Rollback & Data-Loss Safety

**Status:** **FAIL (Destructive Rollback / Non-Transactional Risk)**

### Findings
1. **Rollback Classification:** **Destructive / Forward-Fix Preferred**
   - **File:** `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` (lines 623–629)
   - **Observed Behavior:** The documented rollback drops `public.payment_webhook_events` and `public.payment_attempts`, and drops `orders.expires_at` and `orders.payment_mode`, permanently destroying all test payment attempt records, Razorpay order/payment IDs, and webhook audit history.
   - **Backfill Note (`0018` lines 15–17):** `UPDATE public.orders SET payment_mode = CASE WHEN is_demo THEN 'demo' ELSE 'razorpay_test' END WHERE payment_mode = 'demo'` is safe only because `0002`+ production orders have `is_demo = true` (no live Razorpay orders exist pre-0018).
   - **Status:** Verified in code.

---

## 8. Finding Register (Sorted by Severity)

| ID | Severity | Area | File & Lines | Description | Status |
|---|---|---|---|---|---|
| F-01 | **CRITICAL** | Audit 1 | `0018` L117–279; `orders/route.ts` L113–126 | `public.place_order` (9-arg) and `private.place_order_atomic` (10-arg) added without dropping old 8-arg/9-arg overloads or granting `EXECUTE` to `authenticated`; 8-arg demo calls fail with `SQLSTATE 42725`. | Verified in code |
| F-02 | **HIGH** | Audit 1 & 4 | `payment-transitions.ts`; `expire-orders.ts`; `0018` L369, L546 | `serviceDb.schema("private").rpc(...)` fails with `PGRST106` on default Supabase PostgREST configs where `private` is not an exposed schema. | Verified in code |
| F-03 | **HIGH** | Audit 2 | `src/app/api/webhooks/razorpay/route.ts` L1–185 | Webhook lease `markProcessed()` / `markFailed()` lacks a fencing token or `WHERE locked_until = ... AND status = 'processing'` guard, allowing stale workers to overwrite newer `processed` state. | Verified in code |
| F-04 | **MEDIUM** | Audit 4 | `src/lib/payments/expire-orders.ts` L1–27 | `expireAbandonedTestOrders()` has no scheduled caller/cron/API endpoint; abandoned unpaid orders retain stock indefinitely. | Verified in code |
| F-05 | **MEDIUM** | Audit 5 | `0018` L623–629 | Rollback drops `payment_attempts` and `payment_webhook_events`, causing permanent loss of payment/webhook audit history. | Verified in code |

---

## 9. Staging Safety & Environment Isolation

- **Production (`gaevrblykunymdothkoi`):** Untouched. `0018_razorpay_test_mode_payments.sql` remains in `supabase/migrations_proposed/` and has NOT been promoted or applied.
- **Staging (`obuzcvqfzkgmaicpzzad`):** Untouched during this read-only audit.
- **Recommendation:** Do **NOT** apply `0018` to staging or production until F-01, F-02, and F-03 are remediated.

---

## 10. Required PostgreSQL Concurrency Tests (Before Staging Sign-Off)

Real two-connection PostgreSQL tests (`READ COMMITTED`) must be executed against staging once F-01–F-03 are fixed:
1. **Scenario A (Capture vs. Cancel Race):** Connection 1 locks `orders` in `transition_razorpay_test_payment('captured')`; Connection 2 simultaneously calls `update_order_status('cancelled')`. Verify serialization without deadlock and that a captured order cannot be cancelled without refund handling.
2. **Scenario B (Cancel First vs. Late Webhook Capture):** Connection 1 cancels order (`update_order_status('cancelled')`) and restores stock; Connection 2 calls `transition_razorpay_test_payment('captured')`. Verify `transition_razorpay_test_payment` returns `ok: false` and flags manual review/refund without flipping `orders.payment_status` to `'paid'`.
3. **Scenario C (`place_order` 8-arg & 9-arg Calls):** Verify `authenticated` role can call `public.place_order` with both 8 arguments (`is_demo = true`) and 9 arguments (`p_payment_mode = 'razorpay_test'`) without `42725` ambiguity or permission error.
4. **Scenario D (`expire_abandoned_test_orders` + `SKIP LOCKED`):** Verify two concurrent expiry runs do not double-restore `product_variants.stock`.
5. **Scenario E (Webhook Lease Fencing):** Verify a stalled Worker A cannot overwrite Worker B's `processed` event back to `failed`.

---

## 11. Test & Build Evidence Scope

- **Unit Tests / Typecheck / Build:** Mocked unit tests (`46/46`), `tsc --noEmit`, and `next build` were reported passing prior to this audit, **but mocked unit tests do NOT validate PostgreSQL DDL, function overloads, grants, PostgREST schema exposure, or row-lock concurrency.**
- **No database mutations or test runs were executed during this strictly read-only audit.**

---

## 12. Summary Matrix for Final Sign-Off

| Audit Area | Status | Blocking? |
|---|---|---|
| 1. Atomic Payment & Cancellation Serialization | **FAIL** | Yes (F-01, F-02) |
| 2. Webhook Lease Recovery & Idempotency | **FAIL** | Yes (F-03) |
| 3. Financial Isolation Matrix | **PASS** | No |
| 4. Abandoned Order Expiry & Inventory Safety | **FAIL** | Yes (F-02, F-04) |
| 5. Migration 0018 Rollback & Data-Loss Safety | **FAIL** | Advisory / Forward-fix |

---

## 13. Recommended Remediation Order

1. In `0018_razorpay_test_mode_payments.sql`:
   - `DROP FUNCTION IF EXISTS public.place_order(text, text, text, text, jsonb, jsonb, text, boolean);`
   - `DROP FUNCTION IF EXISTS private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, text, boolean);`
   - Add `REVOKE ALL / GRANT EXECUTE ON FUNCTION public.place_order(text, text, text, text, jsonb, jsonb, text, boolean, text) TO authenticated;`.
2. Expose `transition_razorpay_test_payment` and `expire_abandoned_test_orders` via `service_role`-only `public` wrapper functions (revoking `public, anon, authenticated`), or stop calling `.schema("private").rpc(...)` from `supabase-js`.
3. Add a `lease_token` (or `locked_until` + `status = 'processing'` CAS guard) to `payment_webhook_events` updates in `src/app/api/webhooks/razorpay/route.ts`.
4. Wire `expireAbandonedTestOrders()` to a protected cron/scheduled endpoint.
5. Re-run typecheck, tests, and execute the 5 real PostgreSQL tests on staging (`obuzcvqfzkgmaicpzzad`).

---

## 14. Sign-Off

- **Audit Verdict:** **`BLOCKED — REMEDIATION REQUIRED`**
- **Next Gate:** Remediate F-01 through F-04 locally, then execute real PostgreSQL concurrency & overload verification on staging (`obuzcvqfzkgmaicpzzad`).
