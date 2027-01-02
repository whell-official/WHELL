# WHELL Phase 8C.12 — Production Checkout & Order Compatibility Audit

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase:** `gaevrblykunymdothkoi`  
**Audit Date:** 2027-01-02  
**Audit Mode:** Strictly Read-Only Forensic Audit (No DB mutations, no file/config/credential changes, no installs, no deployments)

---

## Final Verdict

**`INCONCLUSIVE — INSUFFICIENT EVIDENCE`**

- **Why `INCONCLUSIVE`:** Section 2 requires live verification of the *current* production database baseline (`0001`–`0017`, `public.orders`, `public.order_items`, `public.product_variants`, constraints, RLS, triggers, functions, and absence of `0018` objects) without assuming prior audit results remain accurate. In this session, `$env:PROD_DB_URL` is unset (`PROD_DB_URL_SET=False`) and `psql` is not installed, so live production SQL inspection could not be executed.
- **What IS Verified:** Complete static source-code and migration compatibility audit across the checkout flow, order lifecycle, payment status handling, Razorpay routes, financial isolation, and security boundaries.

---

## 1. Executive Summary

- **Source-Code Compatibility:** The local Phase 8C.4/0018.1 codebase (`0018_razorpay_test_mode_payments.sql` + `src/app/api/orders/route.ts` + `src/lib/payments/*` + `src/app/api/payments/razorpay/*` + `src/app/api/webhooks/razorpay/route.ts`) is architecturally compatible with the `0001`–`0017` schema baseline, **provided Migration `0018` is applied before deploying the Phase 8C application code**.
- **Critical Gap:** Live production DB state on `gaevrblykunymdothkoi` was not re-queried in this session (blocked by missing `$env:PROD_DB_URL`), and Migration `0018.1` has not yet been executed on an isolated PostgreSQL runtime.

---

## 2. Production Database Baseline Verification Status

| Object / Check | Current Session Status | Expected Baseline (`0001`–`0017`) |
|---|---|---|
| Migration history (`0001`–`0017`) | **NOT VERIFIED LIVE** (`PROD_DB_URL_SET=False`) | `0001`–`0017` applied; `0018` absent |
| `public.orders` columns/constraints/RLS | **NOT VERIFIED LIVE** | `id`, `order_number`, `user_id`, `subtotal`, `status`, `payment_status`, `is_demo`, `idempotency_key`, `created_at`, `updated_at`; `trg_orders_updated_at`; `payment_mode` & `expires_at` absent |
| `public.order_items` & `public.product_variants` | **NOT VERIFIED LIVE** | `order_items.qty check (qty >= 1 and qty <= 10)`, `product_variants.stock` |
| `public.place_order`, `private.place_order_atomic`, `public.update_order_status` | **NOT VERIFIED LIVE** | 8-arg `place_order` (`0011`), 9-arg `place_order_atomic` (`0016`), 2-arg `update_order_status` (`0012`) |
| `payment_attempts`, `payment_webhook_events`, `0018` RPCs | **NOT VERIFIED LIVE** | Expected absent until `0018` is approved & applied |

---

## 3. Checkout Execution Sequence (Verified in Source Code)

1. **Frontend (`src/components/checkout/CheckoutForm.tsx` lines 49–165):**
   - Supports `PaymentMethod = "razorpay_test" | "demo"` (defaults to `"razorpay_test"` at line 60).
   - Validates fields via `validateCheckout()`, holds stable client `idemKey`, calls `useStore().placeOrder(...)` (which posts to `/api/orders`), and if `paymentMethod === "razorpay_test"`, calls `startRazorpayCheckout(orderId, orderNumber)` -> `POST /api/payments/razorpay/create-order` -> opens Razorpay Checkout JS -> `POST /api/payments/razorpay/verify`.
2. **Checkout API (`src/app/api/orders/route.ts` lines 15–135):**
   - Enforces same-origin JSON (`origin` host === `host`, `content-type: application/json`, lines 16–24) and in-memory IP rate limit (`30 / 10 min`, lines 26–31).
   - Authenticates user via `supabase.auth.getUser()` (`401` if missing, lines 37–41).
   - Validates customer fields (`validateCheckout`), items (`1..20` items, `qty 1..5`, `published` status, valid size, lines 43–77), and fresh stock via `loadCatalogFresh()` (lines 58–89).
   - Checks `useRazorpayTest = body?.paymentMode === "razorpay_test"` (`503` if `isRazorpayTestConfigured()` is false, lines 108–111).
   - Calls `supabase.rpc("place_order", { ..., p_is_demo: !useRazorpayTest, p_payment_mode: useRazorpayTest ? "razorpay_test" : "demo" })` (lines 113–128).
3. **Database RPC (`0011` / `0016` / `0018`):**
   - `public.place_order` (`SECURITY DEFINER`, `SET search_path = ''`) resolves `v_uid := (select auth.uid())`, rejects `null`, and delegates to `private.place_order_atomic`.
   - `private.place_order_atomic` enforces idempotency (`idempotency_key`), inserts `public.orders` (`subtotal = 0`, `status = 'placed'`), locks each `public.product_variants` row `FOR UPDATE`, validates `v_variant.stock >= v_qty`, deducts `stock`, inserts `public.order_items` using authoritative `public.products.price`, and updates `orders.subtotal`.
4. **Distinguishing Demo vs. Payment Orders:**
   - Pre-`0018` (`0016`): Only `is_demo` (`boolean`) and `payment_status` (`'demo'` vs `'pending'`) exist; no explicit `payment_mode` discriminator.
   - Post-`0018`: Explicit `orders.payment_mode` (`'demo'` | `'razorpay_test'`) + `orders.expires_at`.

---

## 4. Order Lifecycle Analysis (`public.update_order_status`)

- **Permitted States (`0012` lines 1–70; `0018` lines 311–399):** `placed`, `packed`, `shipped`, `delivered`, `cancelled`.
- **Role Authorization:** Requires `v_uid is not null` and `private.has_staff_or_admin_role()`.
- **Allowed Transitions:** `placed -> packed|cancelled`, `packed -> shipped|cancelled`, `shipped -> delivered`.
- **Stock Restoration & Duplicate Cancel Guard:** Locks `public.orders FOR UPDATE`. If `v_order.status = p_next_status`, returns immediately without restoring stock. In `0018`, before cancelling, checks `payment_attempts` (`FOR UPDATE`) and rejects cancellation if `v_order.payment_status = 'paid'` or a `'captured'` attempt exists.
- **Inconsistency Note (Pre-`0018`):** In `0012`, `update_order_status` does not check `payment_status = 'paid'` before cancelling; `0018` closes this gap. Also note `src/components/admin/pages/Commerce.tsx` (lines 85–88) edits client-side `useAppStore()` demo state rather than live `public.orders`.

---

## 5. Payment-Status Behavior

- **Allowed Values (`0002` lines 127–128):** `payment_status text not null default 'demo' check (payment_status in ('demo', 'pending', 'paid', 'failed', 'refunded'))`.
- **Demo Identification:** `is_demo = true` and `payment_status = 'demo'`.
- **Dashboard / Reporting:** `Dashboard.tsx`, `Intelligence.tsx`, `analytics.ts`, and `Commerce.tsx` read `useAppStore()` (`localStorage` demo state) and `Commerce.tsx` separately queries `/api/payments/razorpay/attempts` labeled `"TEST MODE ONLY — excluded from live settlement totals and GMV"` (line 93).

---

## 6. Razorpay Compatibility Assessment

| # | Compatibility Area | Verified Source/SQL Finding |
|---|---|---|
| 1 | 8-arg `public.place_order` | `0018` drops 8-arg `0011` and replaces with 9-arg (`p_payment_mode text default null`), preserving 8-arg callers (`p_is_demo = true -> 'demo'`). |
| 2 | 9-arg `private.place_order_atomic` | `0018` drops 9-arg `0016` and replaces with 10-arg (`service_role` only). |
| 3 | `SECURITY DEFINER` & `search_path` | All `0018` functions use `SECURITY DEFINER` and `SET search_path = ''`. |
| 4 | PostgREST schema exposure | `0018.1` uses `public.service_*` wrappers (`service_role` only), avoiding `.schema("private").rpc(...)` (`PGRST106`). |
| 5 | Service-role-only operations | `createServiceRoleClient()` used in `create-order`, `verify`, `webhooks/razorpay`, `expire-orders`; `payment_transitions.ts` has no unsafe fallback. |
| 6 | Payment attempt uniqueness | `idx_payment_attempts_active_order` enforces 1 active/captured attempt per order (`('created','pending','authorized','captured')`). |
| 7 | Capture vs. cancel race | Consistent lock order `orders -> payment_attempts -> product_variants` in `0018` (untested on live Postgres). |
| 8 | Webhook idempotency & fencing | Raw-body HMAC-SHA256 + `service_claim_razorpay_webhook_event` + `lease_token` CAS (`webhooks/razorpay/route.ts`). |
| 9 | Expiry & stock restoration | `expire_abandoned_test_orders` (`SKIP LOCKED`), wired to `POST /api/internal/payments/expire-test-orders` (secret-protected, unscheduled). |
| 10 | Mode isolation | `0018.1` permits only `'demo'` and `'razorpay_test'` (`'live'` rejected at table check and RPC). |

---

## 7. Financial Isolation Assessment

- No GST, CGST/SGST/IGST/UGST, Section 52 TCS, Section 194 TDS, partner payable, commission, settlement, GL, or EcoPoints logic is altered by `0018` or the Phase 8C routes.
- Future live reporting queries against `public.orders` must filter `WHERE payment_mode = 'live'` (never `is_demo = false` alone).

---

## 8. Security Findings

- **Auth & Ownership:** `/api/orders` (`supabase.auth.getUser()`), `/api/payments/razorpay/create-order` (`order.user_id !== authData.user.id -> 403`), `/api/payments/razorpay/verify` (`attempt.user_id !== authData.user.id -> 403`), `public.place_order` (`auth.uid()`).
- **Authoritative Totals:** Server computes `subtotal` in PostgreSQL from `public.products.price`; `create-order` derives `amountPaise` from `order.subtotal`, never client-supplied amounts.
- **Webhook & Cron Auth:** Raw-body HMAC-SHA256 on `/api/webhooks/razorpay`; `timingSafeEqual` on `PAYMENT_EXPIRY_CRON_SECRET` in `/api/internal/payments/expire-test-orders`.

---

## 9. Findings by Severity

- **Critical:** None in local `0018.1` source/SQL (prior `F-01` overload & `pg_catalog.nullif` were remediated locally).
- **High (Verification Gap):** Live production database baseline (`gaevrblykunymdothkoi`) could not be inspected in this session (`PROD_DB_URL_SET=False`), and `0018.1` has not been executed on an isolated PostgreSQL instance.
- **Medium:** Deployed `1d08768` app must NOT be updated to Phase 8C app code before `0018` is applied, because Phase 8C `orders/route.ts` passes `p_payment_mode`.
- **Low:** `orders/route.ts` and `create-order/route.ts` use in-memory rate limiting (`Map`), which is per-serverless-instance on Netlify.

---

## 10. Unresolved Questions & Testing Limitations

1. Live `gaevrblykunymdothkoi` schema/data state (`is_demo = false` count, `0001`–`0017` drift) is unverified in this session.
2. Two-connection PostgreSQL concurrency (`tests/db/run-0018-integration.mjs`) is `BLOCKED` locally (no PostgreSQL/Docker/`pg`).

---

## 11. Recommended Sequence

1. Run the Phase 8C.6 read-only SQL Editor queries on `gaevrblykunymdothkoi` to verify current baseline and `is_demo = false` count.
2. Provision a disposable PostgreSQL 17 runtime and execute `tests/db/setup-0018.mjs`, `run-0018-integration.mjs`, `teardown-0018.mjs`.
3. Take a verified production backup (`pg_dump` / PITR), apply `0018`, then deploy Phase 8C code.
