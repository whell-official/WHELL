# WHELL — Phase 8C.4: Critical Findings Remediation Report

**Project:** `D:\whell-store-updated\whell`  
**Date:** 2027-01-02  
**Mode:** Local Implementation Only (No remote DB mutations, no `0018` execution, no Git push, no deployment, no `.env*` edits)  
**Reference Audit:** `docs/payments/PHASE_8C_3_CRITICAL_FORENSIC_VERIFICATION_REPORT.md`  
**Staging-Readiness Verdict:** **`APPROVED FOR ISOLATED DATABASE VALIDATION`**

---

## 1. Findings Remediated (F-01 through F-05)

| ID | Severity | Finding | Remediation Summary |
|---|---|---|---|
| **F-01** | Critical | `public.place_order` (9-arg) & `private.place_order_atomic` (10-arg) overloads + missing `authenticated` grant | Explicitly dropped prior 8-arg `public.place_order` and 9-arg `private.place_order_atomic` in `0018` before creating replacements; granted `EXECUTE` on 9-arg `public.place_order` to `authenticated` (revoking `public, anon`) and restricted `private.place_order_atomic` to `service_role`; updated all app call sites to pass `p_payment_mode`. |
| **F-02** | High | `.schema("private").rpc(...)` fails on default PostgREST + unsafe non-atomic fallback in `payment-transitions.ts` | Added `service_role`-only `public` wrapper RPCs (`service_transition_razorpay_test_payment`, `service_expire_abandoned_test_orders`, `service_claim_razorpay_webhook_event`); removed `.schema("private")` calls and removed the non-atomic TypeScript fallback in `payment-transitions.ts`. |
| **F-03** | High | Webhook lease lacked fencing token / CAS guard | Added `lease_token uuid` to `payment_webhook_events`, atomic `service_claim_razorpay_webhook_event` RPC, and `WHERE event_id = ... AND status = 'processing' AND lease_token = ...` CAS checks on `markProcessed()` and `markFailed()`. |
| **F-04** | Medium | `expireAbandonedTestOrders()` had no caller/endpoint | Added protected `POST /api/internal/payments/expire-test-orders` authenticated via `PAYMENT_EXPIRY_CRON_SECRET` (`crypto.timingSafeEqual`), failing closed (`503` unconfigured, `401` unauthorized) with bounded batch size (`1..200`). |
| **F-05** | Medium | `0018` rollback notes dropped `payment_attempts` & `payment_webhook_events` | Replaced destructive rollback notes with a forward-fix and non-destructive recovery strategy preserving `payment_attempts`, `payment_webhook_events`, and `orders.payment_mode`/`expires_at`. |

---

## 2. Exact Files Changed

1. `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` (local unapplied migration)
2. `src/lib/payments/payment-transitions.ts`
3. `src/lib/payments/expire-orders.ts`
4. `src/app/api/orders/route.ts`
5. `src/lib/services/order-service.ts`
6. `src/app/api/webhooks/razorpay/route.ts`
7. `src/app/api/internal/payments/expire-test-orders/route.ts` (new)
8. `tests/razorpay-test-mode.test.ts`
9. `tsconfig.test.json`

---

## 3. Before-and-After SQL Signatures (F-01 & F-02)

### Before (`0011` / `0016` + prior `0018` draft)
- `private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, text, boolean)` (9 args) AND `private.place_order_atomic(..., boolean, text)` (10 args) coexisted.
- `public.place_order(text, text, text, text, jsonb, jsonb, text, boolean)` (8 args) AND `public.place_order(..., boolean, text)` (9 args) coexisted without `authenticated` grant on the 9-arg signature.
- `private.transition_razorpay_test_payment(...)` and `private.expire_abandoned_test_orders(...)` had no `public` wrappers.

### After (`0018` remediated)
- Dropped:
  - `public.place_order(text, text, text, text, jsonb, jsonb, text, boolean)`
  - `private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, text, boolean)`
- Active signatures:
  - `private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, text, boolean, text)` (`SECURITY DEFINER`, `SET search_path = ''`, revoked from `public, anon, authenticated`, granted to `service_role`)
  - `public.place_order(text, text, text, text, jsonb, jsonb, text, boolean, text)` (`SECURITY DEFINER`, `SET search_path = ''`, revoked from `public, anon`, granted to `authenticated`)
  - `public.service_transition_razorpay_test_payment(text, text, text, text, text, uuid)` (`SECURITY DEFINER`, `SET search_path = ''`, `service_role` only)
  - `public.service_expire_abandoned_test_orders(integer)` (`SECURITY DEFINER`, `SET search_path = ''`, `service_role` only)
  - `public.service_claim_razorpay_webhook_event(text, text, text, text, text, integer)` (`SECURITY DEFINER`, `SET search_path = ''`, `service_role` only)

---

## 4. Permission & RPC Security Design

- All three new `public.service_*` wrappers execute `REVOKE ALL ... FROM PUBLIC, anon, authenticated;` and `GRANT EXECUTE ... TO service_role;`.
- Each wrapper uses `SECURITY DEFINER` with `SET search_path = ''` and validates inputs (`p_razorpay_order_id` non-empty, `p_target_status in ('captured', 'failed', 'authorized', 'cancelled')`, `p_source in ('verify', 'webhook')`, `p_limit` clamped `1..200`, `p_lease_seconds` clamped `5..300`).
- `applyCanonicalPaymentState()` in `src/lib/payments/payment-transitions.ts` no longer falls back to non-atomic `.from("payment_attempts").update(...)` + `.from("orders").update(...)` calls; if `rpc()` is absent or errors, it returns `{ ok: false }` safely without mutating state.

---

## 5. Webhook Lease Fencing Implementation (F-03)

- `public.payment_webhook_events` includes `lease_token uuid`.
- `POST /api/webhooks/razorpay` calls `service_claim_razorpay_webhook_event(...)`:
  - Inserts new event with `status = 'processing'` and a fresh `gen_random_uuid()` `lease_token`.
  - On conflict, locks the row `FOR UPDATE`: returns `duplicate` if `status = 'processed'`, returns `locked` (`409`) if `status = 'processing'` and `locked_until > now()`, or reclaims expired/`failed` events with a new `lease_token` and incremented `attempt_count`.
- `markProcessed()` and `markFailed()` execute conditional updates matching `.eq("event_id", eventId).eq("status", "processing").eq("lease_token", leaseToken).select("id")`. A stale worker whose lease was reclaimed matches 0 rows and receives `409 Stale webhook lease rejected` without altering the newer worker's result.

---

## 6. Expiry Invocation Architecture (F-04)

- Endpoint: `POST /api/internal/payments/expire-test-orders`
- Auth: Requires `PAYMENT_EXPIRY_CRON_SECRET` env var (`503` if unset) and matching `x-cron-secret` or `Authorization: Bearer <secret>` header (`401` if missing/invalid, verified with `crypto.timingSafeEqual`).
- Batch limit: Clamped to `1..200` (default `50`).
- Underlying SQL `private.expire_abandoned_test_orders()` uses `FOR UPDATE OF o SKIP LOCKED`, skips any order with `'authorized'` or `'captured'` attempts, marks open attempts `'expired'`, restores `product_variants.stock`, cancels `placed` orders, and logs `ORDER_EXPIRED_UNPAID`.
- **Staging Scheduling (after explicit approval):** Configure `PAYMENT_EXPIRY_CRON_SECRET` in staging and invoke `POST /api/internal/payments/expire-test-orders` every 5–10 minutes via a Netlify Scheduled Function or external scheduler passing `x-cron-secret`. **No production schedule is activated.**

---

## 7. Rollback & Recovery Strategy (F-05)

- **Prerequisite:** Confirm Supabase PITR / `pg_dump` snapshot before applying `0018`.
- **Non-destructive policy:** Never drop `public.payment_attempts`, `public.payment_webhook_events`, `orders.payment_mode`, or `orders.expires_at` in routine rollback; preserve all Razorpay IDs, webhook records, and test/live order classification.
- **Reversible changes:** Drop/replace `public.service_*` wrappers and `private.*` payment/expiry functions via a forward-fix migration, and restore `0016`/`0011`/`0012` `place_order_atomic`, `place_order`, and `update_order_status` signatures if reverting checkout behavior.

---

## 8. Regression Test & Build Results

- `npm run typecheck` (`tsc --noEmit`): **Exit code `0`**
- `npm test` (`tsc -p tsconfig.test.json && node --require ./tests/setup-mocks.cjs --test .test-dist/tests`): **Exit code `0`** — **50/50 tests passed, 0 failed, 0 skipped** (includes new F-01–F-05 mocked & static SQL regression tests in `tests/razorpay-test-mode.test.ts`).
- `npm run build` (`next build`): **Exit code `0`** — compiled, linted, typechecked, and generated static/dynamic routes including `/api/internal/payments/expire-test-orders`.

> **Important Scope Distinction:** All 50 unit/route tests run against **mocked Supabase clients and static SQL regex assertions**. They do **not** replace real PostgreSQL execution for row locks, `SKIP LOCKED`, overload resolution, or `READ COMMITTED` snapshot concurrency.

---

## 9. Remaining Limitations

1. Migration `0018_razorpay_test_mode_payments.sql` remains unapplied locally; PostgreSQL overload resolution, `service_role` wrapper permissions, and two-connection concurrency (`READ COMMITTED`) still require isolated staging database execution (`obuzcvqfzkgmaicpzzad`).
2. `PAYMENT_EXPIRY_CRON_SECRET` is not set in `.env*` and no scheduler is active (by design).

---

## 10. Explicit Staging-Readiness Verdict

**`APPROVED FOR ISOLATED DATABASE VALIDATION`**

All five code/SQL defects (`F-01`–`F-05`) are remediated locally and verified by `typecheck`, `50/50` unit tests, and `next build`. The next gate is applying `0018` to staging (`obuzcvqfzkgmaicpzzad`) and running the real PostgreSQL concurrency, grant, and expiry tests.
