# WHELL — Phase 8C: Razorpay Test Mode Implementation Report

**Project:** `D:\whell-store-updated\whell`  
**Mode:** TEST MODE ONLY (`RAZORPAY_MODE=test`, `rzp_test_*` keys enforced)  
**Date:** 2027-01-02

---

## Final Verdict

**`APPROVED FOR LOCAL TESTING`**

*(All TypeScript checks, `45/45` unit/integration/regression tests, and `next build` pass cleanly. Real end-to-end Razorpay Sandbox checkout requires applying proposed Migration `0018` in an isolated/staging DB first and configuring `RAZORPAY_*` + `SUPABASE_SERVICE_ROLE_KEY` test credentials.)*

---

## 1. Existing Architecture Audit
See [PHASE_8C_EXISTING_PAYMENT_ARCHITECTURE_AUDIT.md](file:///d:/whell-store-updated/whell/docs/payments/PHASE_8C_EXISTING_PAYMENT_ARCHITECTURE_AUDIT.md).

## 2. Payment Flow Architecture
1. Customer submits shipping form in `CheckoutForm` → `POST /api/orders` (`paymentMode: "razorpay_test"`).
2. `public.place_order` → `private.place_order_atomic` creates the canonical `public.orders` row (`status = 'placed'`, `payment_status = 'pending'`, `is_demo = false`), locks `product_variants` `FOR UPDATE`, decrements stock, and computes authoritative `subtotal`.
3. `POST /api/payments/razorpay/create-order` verifies ownership/eligibility, converts `orders.subtotal` INR → integer paise (`rupeesToPaise`), reuses any open `created`/`pending` attempt or creates a Razorpay TEST-MODE order, and persists `payment_attempts`.
4. Browser opens Razorpay Standard Checkout (`TEST MODE`), then sends `{ razorpay_order_id, razorpay_payment_id, razorpay_signature }` to `POST /api/payments/razorpay/verify`.
5. Server verifies HMAC-SHA256 using the **server-stored** `razorpay_order_id` (`timingSafeEqual`), fetches authoritative payment status from Razorpay API (`GET /v1/payments/{id}`), verifies `amount`, `currency === 'INR'`, `order_id`, and `status === 'captured'`, then calls `applyCanonicalPaymentState()`.
6. `POST /api/webhooks/razorpay` verifies `X-Razorpay-Signature` over the raw request body, deduplicates via `payment_webhook_events.event_id`, and converges on `applyCanonicalPaymentState()`.

## 3. Files Inspected
- `src/app/api/orders/route.ts`, `src/components/checkout/CheckoutForm.tsx`, `src/components/views/{CheckoutView,ConfirmationView,AccountView}.tsx`, `src/components/admin/pages/Commerce.tsx`, `src/lib/services/order-service.ts`, `supabase/migrations/{0002,0010,0011,0012}*.sql`.

## 4. Files Created
- `docs/payments/PHASE_8C_EXISTING_PAYMENT_ARCHITECTURE_AUDIT.md`
- `docs/payments/PHASE_8C_RAZORPAY_TEST_MODE_IMPLEMENTATION_REPORT.md`
- `docs/payments/PHASE_8C_RAZORPAY_TEST_MODE_SETUP.md`
- `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` (unapplied)
- `src/lib/supabase/service.ts`
- `src/lib/payments/razorpay.ts`
- `src/lib/payments/payment-transitions.ts`
- `src/app/api/payments/razorpay/create-order/route.ts`
- `src/app/api/payments/razorpay/verify/route.ts`
- `src/app/api/payments/razorpay/attempts/route.ts`
- `src/app/api/webhooks/razorpay/route.ts`
- `tests/razorpay-test-mode.test.ts`

## 5. Files Modified
- `.env.local.example`
- `src/app/api/orders/route.ts`
- `src/components/checkout/CheckoutForm.tsx`
- `src/components/views/AccountView.tsx`
- `src/components/admin/pages/Commerce.tsx`
- `tsconfig.test.json`

## 6. Database Changes Proposed (Unapplied)
- `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql`: adds `public.payment_attempts` (`mode = 'test'` CHECK, unique `razorpay_order_id`, unique partial index on active order attempts) and `public.payment_webhook_events` (`event_id` UNIQUE), with RLS enabled and direct client writes revoked.

## 7. Razorpay Test-Mode Configuration
- `getRazorpayTestConfig()` (`src/lib/payments/razorpay.ts`) fails closed unless `RAZORPAY_MODE === "test"` and `RAZORPAY_KEY_ID` matches `/^rzp_test_[A-Za-z0-9]{8,40}$/`. Live keys (`rzp_live_*`) and `RAZORPAY_MODE=live` are rejected.

## 8. Checkout Integration
- `CheckoutForm.tsx` supports **Razorpay Standard Checkout (`TEST MODE`)** and **Instant demo order**, reuses the same `pendingOrder` on dismiss/retry without creating duplicate WHELL orders, and never marks an order paid from browser callbacks alone.

## 9. Signature Verification Implementation
- `verifyCheckoutSignature()` computes `HMAC-SHA256(serverStoredRazorpayOrderId + "|" + razorpayPaymentId, RAZORPAY_KEY_SECRET)` and compares with `crypto.timingSafeEqual()`, followed by `GET /v1/payments/{id}` verification.

## 10. Webhook Implementation
- `POST /api/webhooks/razorpay` reads `await req.text()` before `JSON.parse()`, verifies `X-Razorpay-Signature` with `RAZORPAY_WEBHOOK_SECRET` (`timingSafeEqual`), deduplicates `event_id` in `payment_webhook_events`, and handles `payment.captured`, `order.paid`, and `payment.failed`.

## 11. Idempotency Behavior
- Order creation preserves `idempotency_key` in `private.place_order_atomic`.
- `create-order` reuses existing `created`/`pending` attempts for the same order/amount (enforced by unique partial index `idx_payment_attempts_active_order`).
- Webhooks deduplicate on `payment_webhook_events.event_id` (`23505`).
- `applyCanonicalPaymentState()` never downgrades a `captured`/`paid` payment.

## 12. Stock Handling
- Preserves `private.place_order_atomic` `FOR UPDATE` variant stock decrement and `public.update_order_status` cancellation restoration.
- Browser popup close leaves the order `pending` without restoring stock; late capture on a `cancelled` order flags `PAYMENT_CAPTURED_AFTER_CANCELLATION` for manual review/refund instead of silently fulfilling.

## 13. Accounting Separation
- Zero live ledger, GST, TCS/TDS, partner payable, or settlement entries are created. Admin UI labels all records `TEST` and excludes them from settlement totals.

## 14. EcoPoints Regression Verification
- Zero EcoPoints files, triggers, or functions exist or were modified.

## 15. Security Audit
- Server-side `getUser()` + ownership checks on `create-order` and `verify`; `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET` remain server-only; timing-safe comparisons on both checkout and webhook signatures; zero secrets logged.

## 16. Test Results
- `npm run typecheck`: **PASS** (`0` errors)
- `npm test`: **PASS** (`45/45` passed, `0` failed, `0` skipped — including 4 new Phase 8C unit/integration/canonical-transition suites)

## 17. Build Results
- `npm run build`: **PASS** (`exit code 0`, `12/12` static pages generated, all `/api/payments/razorpay/*` and `/api/webhooks/razorpay` routes compiled cleanly).

## 18. Known Limitations
- Tests use mocked Supabase and mocked Razorpay REST responses; live Razorpay Sandbox end-to-end verification requires applying Migration `0018` to staging/test DB and setting `RAZORPAY_*` test credentials.
- No automatic cron job cancels abandoned `pending` orders after a timeout yet (manual/staff cancellation via `update_order_status` restores stock).

## 19. Deployment Instructions
- Do **not** deploy or apply `0018` to production without separate owner review and approval. Follow `docs/payments/PHASE_8C_RAZORPAY_TEST_MODE_SETUP.md` for staging/local test setup first.
