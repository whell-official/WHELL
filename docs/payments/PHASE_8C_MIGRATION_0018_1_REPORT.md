# WHELL Phase 8C — Migration 0018.1 SQL Remediation Report

**Project:** `D:\whell-store-updated\whell`  
**Migration File:** `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql`  
**SHA-256:** `2F954556BE20C1D58AE616194FE297226AB8C18E5612805BAB21CE0B628004CC`  
**SQL Integration Test Script:** `tests/sql/0018_razorpay_test_mode_db_tests.sql`  
**Final Verdict:** **`APPROVED FOR ISOLATED TESTING`** (Live PostgreSQL database-level tests are `BLOCKED` until executed on an isolated PostgreSQL/staging database; do **not** claim production readiness without actual database-level validation.)

---

## 1. Detailed Change Report (`0018` -> `0018.1`)

1. **Fixed Invalid `pg_catalog.nullif(...)` Schema Qualification:**
   - `NULLIF` is a SQL keyword expression in PostgreSQL, not a `pg_catalog` function (same root cause fixed for `COALESCE` in Migration `0016`).
   - Replaced `pg_catalog.nullif(pg_catalog.btrim(...), '')` with `nullif(pg_catalog.btrim(coalesce(..., '')), '')` in:
     - `public.service_transition_razorpay_test_payment`
     - `public.service_claim_razorpay_webhook_event`
2. **Rejected `payment_mode = 'live'` Entirely in Test-Mode Phase:**
   - `public.orders.payment_mode` `CHECK` constraint tightened from `('demo', 'razorpay_test', 'live')` to `('demo', 'razorpay_test')`.
   - `private.place_order_atomic` tightened from `v_mode not in ('demo', 'razorpay_test', 'live')` to `v_mode not in ('demo', 'razorpay_test')`.
3. **Restricted Payment Transition RPC to `razorpay_test` Orders:**
   - `private.transition_razorpay_test_payment` now selects `payment_mode` on `public.orders ... FOR UPDATE` and rejects any order where `v_order.payment_mode <> 'razorpay_test'`.
4. **Explicitly Rejected `NULL` Payment Target Statuses (and `NULL` Source):**
   - `private.transition_razorpay_test_payment`: `if p_target_status is null or p_target_status not in ('captured', 'failed', 'authorized', 'cancelled') then ...`
   - `public.service_transition_razorpay_test_payment`: `if p_target_status is null or p_target_status not in (...)` and `if p_source is null or p_source not in ('verify', 'webhook')`.

---

## 2. Static SQL Compatibility Review (Items 5–10)

| Requirement | Status | Verification |
|---|---|---|
| 8-arg `public.place_order` compatibility | **PASS (Static)** | Drops old 8-arg `public.place_order` (`0011`) and 9-arg `private.place_order_atomic` (`0016`); replacement 9-arg `public.place_order(..., p_payment_mode text default null)` accepts 8-arg calls unambiguously and defaults `demo` when `p_is_demo = true`. |
| Private atomic checkout & grants | **PASS (Static)** | `private.place_order_atomic` restricted to `service_role` (`SECURITY DEFINER`, `SET search_path = ''`); `public.place_order` granted to `authenticated` (revoked from `public, anon`). |
| Existing constraints & `updated_at` triggers | **PASS (Static)** | Preserves `orders` and `product_variants` constraints/triggers (`trg_payment_attempts_updated_at` and `trg_payment_webhook_events_updated_at` added for new tables only). |
| Exact-once inventory restoration | **PASS (Static)** | `update_order_status` locks `orders FOR UPDATE` and checks allowed state transitions (`placed`/`packed` -> `cancelled`); `expire_abandoned_test_orders` uses `FOR UPDATE OF o SKIP LOCKED` and transitions `placed` -> `cancelled`. |
| Cancelled/expired order cannot be marked paid | **PASS (Static)** | `transition_razorpay_test_payment` checks `if p_target_status = 'captured' and v_order.status = 'cancelled'`, logs `PAYMENT_CAPTURED_AFTER_CANCELLATION`, and returns `ok: false, late_capture_after_cancellation: true` without updating `orders.payment_status`. |
| Webhook `lease_token` CAS | **PASS (Static)** | `service_claim_razorpay_webhook_event` issues `gen_random_uuid()` `lease_token`; `webhooks/razorpay/route.ts` updates `WHERE event_id = ... AND status = 'processing' AND lease_token = ...`. |

---

## 3. Test Results (Mocked vs. Live PostgreSQL)

### Automated Local Checks (Mocked / Static)
- `npm run typecheck`: **PASS** (Exit code `0`)
- `npm test`: **PASS** (Exit code `0`, **51/51** mocked & static tests passed, `0` failed, `0` skipped)
  - Includes `Phase 8C (0018.1)` static SQL assertions in `tests/razorpay-test-mode.test.ts` verifying zero `pg_catalog.nullif`, `'live'` rejection, `payment_mode = 'razorpay_test'` transition guard, and `NULL` `p_target_status` rejection.

### Required Database-Level Tests (`tests/sql/0018_razorpay_test_mode_db_tests.sql`)
**Status: `BLOCKED`** — No local PostgreSQL / `psql` engine is installed, and applying migrations to staging/production is prohibited in this phase. Mocked Node tests do **not** represent database concurrency verification.

| Database-Level Test Scenario | Status | Reason |
|---|---|---|
| Existing 8-argument `public.place_order` compatibility | **BLOCKED** | Requires live PostgreSQL execution |
| New Razorpay test-mode checkout (`p_payment_mode = 'razorpay_test'`) | **BLOCKED** | Requires live PostgreSQL execution |
| Rejection of `payment_mode = 'live'` (constraint + RPC) | **BLOCKED** | Requires live PostgreSQL execution |
| Payment capture vs. cancellation (`READ COMMITTED` two-connection lock) | **BLOCKED** | Requires live PostgreSQL execution |
| Payment capture vs. expiry | **BLOCKED** | Requires live PostgreSQL execution |
| Two simultaneous expiry workers (`SKIP LOCKED`) | **BLOCKED** | Requires live PostgreSQL execution |
| Duplicate webhook delivery & stale `lease_token` CAS | **BLOCKED** | Requires live PostgreSQL execution |
| Multiple order items & exact-once stock restoration | **BLOCKED** | Requires live PostgreSQL execution |

---

## 4. Final Verdict

**`APPROVED FOR ISOLATED TESTING`**

Migration `0018_razorpay_test_mode_payments.sql` (0018.1) is ready to be executed and verified against an isolated PostgreSQL / staging database using [0018_razorpay_test_mode_db_tests.sql](file:///d:/whell-store-updated/whell/tests/sql/0018_razorpay_test_mode_db_tests.sql). Do **not** apply to production until all 8 database-level tests pass in isolation.
