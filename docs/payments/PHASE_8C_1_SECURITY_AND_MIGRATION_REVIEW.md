# WHELL — Phase 8C.1: Razorpay Test Integration Security & Migration Review

**Project:** `D:\whell-store-updated\whell`  
**Date:** 2027-01-02  
**Mode:** Strictly Read-Only Forensic Review (No code, SQL, DB, R2, or deployment changes)

---

## 1. Executive Verdict

**`BLOCKED — REMEDIATION REQUIRED`**

While the core Razorpay test-mode security primitives (`rzp_test_` enforcement, timing-safe HMAC-SHA256 verification, server-side payment status fetch, raw-body webhook verification, and amount/currency checks) are solid and `45/45` mocked tests pass, **four concrete concurrency, financial-isolation, and reliability gaps** must be remediated before applying Migration `0018` to staging or running sandbox tests:

1. **HIGH — Missing `is_test` / `payment_mode` discriminator on `public.orders` (`p_is_demo: false`):** Razorpay test orders are stored with `is_demo = false` and `payment_status = 'paid'`. Future or live SQL queries on `public.orders` filtering `is_demo = false` cannot distinguish Razorpay test orders from real paid orders without joining `payment_attempts`.
2. **HIGH — Non-atomic `applyCanonicalPaymentState()` race with `public.update_order_status('cancelled')`:** `applyCanonicalPaymentState()` reads `orders.status` in one query and updates `orders.payment_status = 'paid'` in a separate query without `FOR UPDATE` or `AND status <> 'cancelled'` in the `UPDATE` filter, allowing a concurrent cancellation and capture under PostgreSQL `READ COMMITTED` to mark a cancelled (stock-restored) order as `'paid'`.
3. **MEDIUM — Webhook idempotency inserted before processing:** `POST /api/webhooks/razorpay` inserts `event_id` into `payment_webhook_events` **before** `applyCanonicalPaymentState()`. If `applyCanonicalPaymentState()` fails transiently, Razorpay retries receive `200 { duplicate: true }` and are permanently skipped.
4. **MEDIUM — Missing abandoned `pending` order expiry + orphan Razorpay order handling:** Abandoned `pending` orders decrement `product_variants.stock` immediately in `private.place_order_atomic`, with no automatic expiry/release job yet.

---

## 2. Migration 0018 Review (`supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql`)

- **Foreign Keys & Deletion:** `payment_attempts.order_id` → `public.orders(id) ON DELETE CASCADE`; `user_id` → `auth.users(id) ON DELETE SET NULL`. Safe and compatible with `0001`–`0017`.
- **Unique Constraints & Indexes:** `razorpay_order_id` UNIQUE; `idx_payment_attempts_payment_id` unique partial index (`WHERE razorpay_payment_id IS NOT NULL`); `idx_payment_attempts_active_order` unique partial index (`WHERE status IN ('created', 'pending', 'authorized', 'captured')`) prevents concurrent active gateway orders per WHELL order.
- **RLS & Grants:** RLS enabled on both tables; `anon` has zero grants; `authenticated` has `SELECT` only (`payment_attempts_select_own_or_staff`, `payment_webhook_events_admin_read`). Direct client writes are revoked; writes require server-side service role.
- **Rollback:** Clean `DROP TABLE IF EXISTS public.payment_webhook_events; DROP TABLE IF EXISTS public.payment_attempts;`.
- **Gap:** Does not add a `payment_mode` / `is_test_payment` column on `public.orders` (or an atomic `SECURITY DEFINER` transition RPC) to close Findings #1 and #2.

---

## 3. Financial Isolation Review

- **Current Admin UI (`Dashboard.tsx`, `Commerce.tsx`, `Intelligence.tsx`):** Currently reads `localStorage` (`useAppStore`), so live `public.orders` rows are not yet aggregated into those charts. `Commerce.tsx` displays `/api/payments/razorpay/attempts` in a separate `TEST`-badged table excluded from settlement totals.
- **Database Risk (`public.orders`):** Because `POST /api/orders` passes `p_is_demo: false` for Razorpay test orders, `public.orders` holds `is_demo = false, payment_status = 'paid'` with no `payment_mode = 'test'` column. Any direct SQL report, export, or future server-side GMV/settlement query on `public.orders` will treat test orders as real revenue unless it joins `payment_attempts` or `public.orders` carries an explicit `payment_mode` discriminator.

---

## 4. Inventory Lifecycle Review

- **Stock Decrement & Restoration:** `private.place_order_atomic` locks `product_variants` `FOR UPDATE` and decrements stock once per order; `public.update_order_status('cancelled')` restores stock once inside a transaction.
- **Missing Automatic Expiry:** Abandoned `pending` Razorpay orders hold decremented stock indefinitely until manually cancelled by staff/admin (scheduled expiry/cleanup is not yet implemented).
- **Late Capture:** `applyCanonicalPaymentState()` flags `PAYMENT_CAPTURED_AFTER_CANCELLATION` if `order.status === 'cancelled'` at read time, though it lacks row-level serialization against concurrent cancellation.

---

## 5. Payment Security Review

- **Verified Strong Controls:**
  - `getRazorpayTestConfig()` (`src/lib/payments/razorpay.ts`) rejects `RAZORPAY_MODE !== 'test'` and non-`rzp_test_*` keys.
  - `rupeesToPaise()` converts integer/decimal INR safely (`Math.round(amount * 100)`).
  - `verifyCheckoutSignature()` uses the **server-stored** `razorpay_order_id` and `crypto.timingSafeEqual()`.
  - `verify` (`src/app/api/payments/razorpay/verify/route.ts`) enforces `auth.getUser()`, `attempt.user_id === user.id`, signature check, and server-side `GET /v1/payments/{id}` check (`order_id`, `currency === 'INR'`, `amount === amount_paise`, `status === 'captured'`).
  - `webhook` (`src/app/api/webhooks/razorpay/route.ts`) reads raw body via `req.text()` before `JSON.parse()` and verifies `X-Razorpay-Signature` with `timingSafeEqual()`.
- **Weaknesses Found:**
  - `create-order` (`src/app/api/payments/razorpay/create-order/route.ts`): if `createRazorpayOrderOnApi()` succeeds and `payment_attempts.insert()` fails, the external Razorpay order is orphaned without reconciliation.

---

## 6. Concurrency Analysis

1. **Verify vs. Cancel Race (`READ COMMITTED`):** `applyCanonicalPaymentState()` performs `SELECT` then `UPDATE` without `FOR UPDATE` and updates `orders` with `.in("payment_status", ["pending", "failed"])` without `.neq("status", "cancelled")`. Concurrent `update_order_status('cancelled')` + `verify` can leave a cancelled order marked `'paid'`.
2. **Webhook Retry After Failure:** Inserting `payment_webhook_events` prior to `applyCanonicalPaymentState()` prevents Razorpay retries from re-processing after a transient failure.

---

## 7. Test Coverage Gaps

- **Verified (`npm test`):** `45/45` passed (`0` failed, `0` skipped), including 4 Phase 8C mocked unit/integration tests.
- **Confirmed Gaps (All tests are mocked; 0 live PostgreSQL / Razorpay sandbox tests executed):**
  1. No PostgreSQL concurrency tests for `verify` vs. `update_order_status('cancelled')`.
  2. No test for webhook retry after `applyCanonicalPaymentState()` failure.
  3. No test for `create-order` DB-insert failure / orphaned Razorpay order recovery.
  4. No test verifying `public.orders` financial-report isolation (`is_demo = false` test orders).
  5. No end-to-end PostgreSQL `place_order_atomic` + `update_order_status` + `payment_attempts` integration test.

---

## 8. Required Remediation Before Sandbox Testing

1. **Add atomic PostgreSQL payment transition guard (or `SELECT ... FOR UPDATE` RPC) + `.neq("status", "cancelled")` check** so concurrent cancellation and capture cannot produce a `cancelled` + `paid` order.
2. **Add an explicit `payment_mode` (`'demo' | 'razorpay_test' | 'live'`) discriminator on `public.orders`** (in proposed Migration `0018`) so real financial aggregations can never count test orders as live GMV.
3. **Move `payment_webhook_events` insert into the success path (or delete/mark failed on error)** so failed webhook processing allows Razorpay retries.
4. **Document/implement abandoned `pending` order expiry** before production launch.

---

## 9. Sandbox Testing Readiness

**Not ready until Remediations #1–#3 are applied to Migration `0018` and the payment transition/webhook handlers.** After remediation, apply `0018` to staging `obuzcvqfzkgmaicpzzad` (never production `gaevrblykunymdothkoi`) and run live Razorpay Sandbox end-to-end tests.
