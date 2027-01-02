# WHELL — Phase 8C: Existing Payment & Checkout Architecture Audit

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase Project:** `gaevrblykunymdothkoi`  
**Date:** 2027-01-02  
**Mode:** Read-Only Architecture Audit (Phase 1)

---

## 1. Existing Order Lifecycle

1. **Pre-check (`POST /api/orders`):**
   - Enforces same-origin JSON, per-IP rate limit (`30` / 10 min), and Supabase SSR authentication (`supabase.auth.getUser()`).
   - Validates shipping fields (`validateCheckout()`), loads fresh uncached inventory via `loadCatalogFresh()`, and checks requested quantities (`1–5` per line, max `20` lines) against current stock.
2. **Atomic Order Creation (`public.place_order` → `private.place_order_atomic`):**
   - `SECURITY DEFINER`, `SET search_path = ''`, owned by `postgres`.
   - Checks `p_idempotency_key` against `public.orders.idempotency_key` (with `unique_violation` race recovery).
   - Inserts `public.orders` with `subtotal = 0`, `status = 'placed'`, `payment_status = case when p_is_demo then 'demo' else 'pending' end`.
   - Loops through `p_items`, reads authoritative `products.price` (`status = 'published'`), locks `public.product_variants` `FOR UPDATE`, decrements `stock`, inserts `public.order_items`, and updates `orders.subtotal`.
3. **Cancellation (`public.update_order_status`):**
   - Staff/admin only; transitions `placed → packed/cancelled`, `packed → shipped/cancelled`, `shipped → delivered`.
   - Transitioning to `'cancelled'` atomically restores `product_variants.stock`.

---

## 2. Existing Database Tables, Constraints & RLS

- **`public.orders` (`0002_whell_commerce_schema.sql`):**
  - `status`: `check (status in ('placed', 'packed', 'shipped', 'delivered', 'cancelled'))`
  - `payment_status`: `check (payment_status in ('demo', 'pending', 'paid', 'failed', 'refunded'))`
  - `is_demo`: `boolean not null default true`
  - `subtotal`: `integer not null check (subtotal >= 0)` (INR rupees)
  - RLS: `orders_select_own_or_staff` (`auth.uid() = user_id or private.has_staff_or_admin_role()`), `orders_update_staff` (`private.has_staff_or_admin_role()`). Direct `INSERT`/`DELETE` revoked for `anon` and `authenticated`.
- **`public.order_items`:**
  - `order_items_select_own_or_staff` (`private.has_staff_or_admin_role()` or parent order owned by `auth.uid()`).

---

## 3. Existing Payment Implementation & Gaps

- `CheckoutForm.tsx` submits directly to `POST /api/orders` and records a browser `localStorage` copy via `useStore.placeOrder()`.
- `POST /api/orders` (`src/app/api/orders/route.ts:118`) hardcodes `p_is_demo: true`, so all orders receive `payment_status = 'demo'`.
- Customers cannot mutate `payment_status` directly from the browser (enforced by RLS).
- **Gaps:** No external payment gateway order creation, no payment attempt persistence table, no webhook idempotency table, no server-side Razorpay signature/API verification, and no customer/admin view of real DB orders & test payment attempts.

---

## 4. Accounting & EcoPoints Boundaries

- **Accounting:** No Chart of Accounts, double-entry ledger, GST (CGST/SGST/IGST/UGST), TCS/TDS, or partner payable/settlement tables exist in `supabase/migrations/`. Phase 8C test-mode payments will remain strictly separated in `payment_attempts` / `payment_webhook_events` (`mode = 'test'`) and will **not** post financial ledger entries.
- **EcoPoints:** No EcoPoints functions or triggers exist in `supabase/migrations/0001`–`0017`. Zero EcoPoints changes will be made.

---

## 5. Proposed Integration Design

1. **Proposed Migration (`0018_razorpay_test_mode_payments.sql` — unapplied):**
   - `public.payment_attempts`: stores `order_id` (FK `public.orders`), `user_id`, `provider = 'razorpay'`, `mode = 'test'`, `razorpay_order_id` (UNIQUE), `razorpay_payment_id` (UNIQUE partial index where not null), `amount_paise` (`> 0`), `currency = 'INR'`, `status` (`created | pending | authorized | captured | failed | cancelled | expired | refunded`), `failure_reason`, `verified_at`, `created_at`, `updated_at`.
   - `public.payment_webhook_events`: stores `event_id` (UNIQUE), `provider = 'razorpay'`, `event_type`, `razorpay_order_id`, `razorpay_payment_id`, `payload_hash`, `processed_at`.
   - RLS: customers can `SELECT` their own `payment_attempts`; `staff`/`admin`/`super_admin` can `SELECT` all `payment_attempts` and `payment_webhook_events`; direct client writes revoked (all writes performed server-side).
2. **Checkout Flow:**
   - `POST /api/orders` supports `paymentMode: "razorpay_test"` (passing `p_is_demo: false` so `orders.payment_status = 'pending'`, `is_demo = false`, preserving `place_order_atomic` locking and idempotency) while preserving `"demo"` fallback when Razorpay test mode is not requested/configured.
   - `POST /api/payments/razorpay/create-order`: authenticates user, verifies order ownership & eligibility (`payment_status in ('pending', 'failed')`, `status = 'placed'`), converts `orders.subtotal` INR → integer paise (`Math.round(subtotal * 100)`), reuses an open `created`/`pending` attempt or creates a Razorpay TEST-MODE order via REST API (`RAZORPAY_KEY_ID` `rzp_test_*`), persists `payment_attempts`, and returns `{ keyId, razorpayOrderId, amountPaise, currency: 'INR', orderNumber, mode: 'test' }`.
   - `POST /api/payments/razorpay/verify`: authenticates user, verifies ownership & server-stored `razorpay_order_id`, verifies HMAC-SHA256 (`timingSafeEqual`), fetches payment from Razorpay REST API (`GET /v1/payments/{id}`) to confirm `status === 'captured'` (or captures/rejects if uncaptured), `order_id === serverStoredRazorpayOrderId`, `amount === expectedPaise`, `currency === 'INR'`, and atomically transitions `payment_attempts.status = 'captured'` and `orders.payment_status = 'paid'`.
   - `POST /api/webhooks/razorpay`: reads raw body via `req.text()`, verifies `X-Razorpay-Signature` with `RAZORPAY_WEBHOOK_SECRET` (`timingSafeEqual`), deduplicates via `payment_webhook_events.event_id`, and converges on the same canonical state transition helper (never downgrading `captured`/`paid` to `failed`).
