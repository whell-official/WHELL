# WHELL — Phase 8C: Razorpay Test Mode Setup Guide

**Strictly Test Mode Only — Never use `rzp_live_` keys or `RAZORPAY_MODE=live`.**

---

## 1. Required Environment Variables

Add these to your local `.env.local` (never commit) or staging/test Netlify environment:

```env
SUPABASE_SERVICE_ROLE_KEY=<server-only-supabase-service-role-key>

RAZORPAY_MODE=test
RAZORPAY_KEY_ID=rzp_test_XXXXXXXXXXXXXX
RAZORPAY_KEY_SECRET=<razorpay-test-key-secret>
RAZORPAY_WEBHOOK_SECRET=<razorpay-test-webhook-secret>
```

- `RAZORPAY_KEY_ID` **must** start with `rzp_test_`.
- Never prefix `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, or `SUPABASE_SERVICE_ROLE_KEY` with `NEXT_PUBLIC_`.

---

## 2. Database Migration (Staging / Isolated Test First)

Review and apply `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` to your **staging** Supabase project (`obuzcvqfzkgmaicpzzad`) first:

- Creates `public.payment_attempts` (`mode = 'test'` enforced)
- Creates `public.payment_webhook_events` (`event_id` unique constraint)
- Enables RLS and grants read-only `SELECT` to `authenticated` (`orders_select_own_or_staff` / `payment_attempts_select_own_or_staff`)

---

## 3. Razorpay Test-Mode Webhook Registration

1. Open **Razorpay Dashboard (Test Mode)** → **Developers → Webhooks → Add New Webhook**.
2. **Webhook URL:** `https://<your-test-or-netlify-domain>/api/webhooks/razorpay`
3. **Secret:** Set a strong random secret and store it as `RAZORPAY_WEBHOOK_SECRET`.
4. **Active Events:** Select:
   - `payment.captured`
   - `payment.failed`
   - `order.paid`

---

## 4. Test Payment Verification Checklist

1. Sign in as a customer on `/login`.
2. Add an in-stock item to cart and open `/checkout`.
3. Confirm **Razorpay Standard Checkout `TEST MODE`** is selected and submit.
4. Complete a simulated Razorpay test payment (e.g. `success@razorpay` UPI or Razorpay test card).
5. Verify `/api/payments/razorpay/verify` returns `200`, `/account` shows the `captured` test payment under **Test payment history**, and `/admin` → **Orders** displays the transaction under **Razorpay test transactions (`TEST`)**.

---

## 5. Secret Rotation

If any `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, or `SUPABASE_SERVICE_ROLE_KEY` is ever exposed, rotate it immediately in the Razorpay / Supabase Dashboard and redeploy.
