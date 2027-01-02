# WHELL — Phase 8C.2: Razorpay Test Mode Critical Remediation Report

**Project:** `D:\whell-store-updated\whell`  
**Mode:** Local Implementation Only (Migration `0018` unapplied; zero production/staging mutations, zero Git push/deploy)  
**Date:** 2027-01-02

---

## Final Verdict

**`APPROVED FOR ISOLATED SANDBOX TESTING`**

Findings 1–4 from Phase 8C.1 have been remediated locally. TypeScript, `46/46` mocked unit/integration tests, and `next build` pass cleanly. Real PostgreSQL concurrency/lock-order verification should be executed against staging (`obuzcvqfzkgmaicpzzad`) once Migration `0018` is approved for staging.

---

## 1. Finding-by-Finding Remediation

| Finding | Remediation | Files |
|---|---|---|
| **#1 Atomic payment/cancellation serialization** | Added `private.transition_razorpay_test_payment()` (`FOR UPDATE` lock order `orders` → `payment_attempts`) and updated `public.update_order_status()` (`orders` → `payment_attempts` → `product_variants`, blocking unpaid cancellation on paid/captured orders). | `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql`, `src/lib/payments/payment-transitions.ts` |
| **#2 Explicit `payment_mode` on `public.orders`** | Added `orders.payment_mode` (`demo \| razorpay_test \| live`), safe historical backfill (`is_demo` → `demo`), updated `place_order_atomic` / `place_order`, `POST /api/orders`, and `order-service.ts`. | `0018_razorpay_test_mode_payments.sql`, `src/app/api/orders/route.ts`, `src/lib/services/{order-service,types}.ts` |
| **#3 Recoverable webhook idempotency** | Added `status` (`received \| processing \| processed \| failed`), `attempt_count`, `locked_until`, `last_error` to `payment_webhook_events`; `POST /api/webhooks/razorpay` uses a 30s lease, returns `409` on active concurrent worker, `500` on retryable failure, and `200` on processed duplicates. | `0018_razorpay_test_mode_payments.sql`, `src/app/api/webhooks/razorpay/route.ts` |
| **#4 Abandoned order expiry** | Added `orders.expires_at` (`+30 minutes` for `razorpay_test`), `private.expire_abandoned_test_orders()` (`FOR UPDATE OF o SKIP LOCKED`), and `src/lib/payments/expire-orders.ts` (not scheduled automatically). | `0018_razorpay_test_mode_payments.sql`, `src/lib/payments/expire-orders.ts` |

---

## 2. SQL Transition Design & Row-Locking Order

All three mutating RPCs acquire row locks in the **exact same strict order** to prevent deadlocks:
1. `public.orders` (`FOR UPDATE`)
2. `public.payment_attempts` (`FOR UPDATE`)
3. `public.product_variants` (`FOR UPDATE`, only during cancellation/expiry stock restoration)

- If `update_order_status('cancelled')` wins first, `transition_razorpay_test_payment()` sees `orders.status = 'cancelled'` and records `PAYMENT_CAPTURED_AFTER_CANCELLATION` for manual review/refund without marking `orders.payment_status = 'paid'`.
- If `transition_razorpay_test_payment('captured')` wins first, `update_order_status('cancelled')` sees `payment_status = 'paid'` / `status = 'captured'` and raises `'Paid orders require refund workflow before cancellation'`, preventing double-release of stock.

---

## 3. Payment-Mode Migration & Financial Aggregation Review

- `public.orders.payment_mode` (`'demo' | 'razorpay_test' | 'live'`) is set explicitly at order creation.
- Existing `Dashboard.tsx`, `Commerce.tsx`, and `Intelligence.tsx` remain isolated (`useAppStore` demo data + separate `TEST`-badged Razorpay table in `Commerce.tsx`), and any future SQL revenue/settlement query can filter `WHERE payment_mode = 'live'`.

---

## 4. Webhook Retry Architecture

- Signature verified over raw body (`req.text()`, `timingSafeEqual`) before any DB write.
- Lease-based `payment_webhook_events` (`processing` with 30s `locked_until` → `processed` on success, `failed` + HTTP `500` on transition failure, `409` on active concurrent worker, `200 { duplicate: true }` when already `processed`).

---

## 5. Inventory Expiry Design

- `private.expire_abandoned_test_orders(p_limit)` selects expired unpaid `razorpay_test` orders (`expires_at < now()`, `status = 'placed'`, `payment_status IN ('pending', 'failed')`) using `FOR UPDATE OF o SKIP LOCKED`, verifies no `authorized`/`captured` payment attempt exists, marks attempts `expired`, restores `product_variants.stock` once, cancels the order, and logs `ORDER_EXPIRED_UNPAID`.

---

## 6. Automated Test & Build Results

- `npm run typecheck`: **PASS** (`0` errors)
- `npm test`: **PASS** (`46/46` passed, `0` failed, `0` skipped; mocked unit/integration tests + static Migration `0018` assertions)
- `npm run build`: **PASS** (`exit code 0`, `12/12` static pages generated)

*(Note: Mocked tests verify application logic and error codes; actual PostgreSQL `READ COMMITTED` serialization must be verified in staging `obuzcvqfzkgmaicpzzad`.)*

---

## 7. Migration Rollback Considerations

1. `DROP FUNCTION IF EXISTS private.expire_abandoned_test_orders(integer);`
2. `DROP FUNCTION IF EXISTS private.transition_razorpay_test_payment(text, text, text, text, text, uuid);`
3. Restore `0016`/`0011`/`0012` definitions of `place_order_atomic`, `place_order`, and `update_order_status`.
4. `DROP TABLE IF EXISTS public.payment_webhook_events;`
5. `DROP TABLE IF EXISTS public.payment_attempts;`
6. `ALTER TABLE public.orders DROP COLUMN IF EXISTS expires_at, DROP COLUMN IF EXISTS payment_mode;`
