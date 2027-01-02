# WHELL Phase 8C.7 — Migration 0018.1 Final Forensic Review Report

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase Project:** `gaevrblykunymdothkoi`  
**Migration Reviewed:** `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql`  
**Database Test Script Reviewed:** `tests/sql/0018_razorpay_test_mode_db_tests.sql`  
**Review Mode:** Independent Read-Only Forensic Review  
**Final Verdict:** **`APPROVED FOR ISOLATED TESTING`** *(with explicit test-harness caveat: `0018_razorpay_test_mode_db_tests.sql` contains commented multi-session templates that must be executed via two real PostgreSQL connections in the isolated staging run)*

---

## 1. SHA-256 Hashes of Reviewed Files

- `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql`:
  `2F954556BE20C1D58AE616194FE297226AB8C18E5612805BAB21CE0B628004CC`
- `tests/sql/0018_razorpay_test_mode_db_tests.sql`:
  `DBD1A8901B04B6BBC3C06FD58138C2C42E669BD285397695772CB3E81B2A68B5`

---

## 2. Migration SQL Forensic Report

Every statement in `0018_razorpay_test_mode_payments.sql` (788 lines) was inspected directly:
- **Transaction Boundaries:** Wrapped in `BEGIN; ... COMMIT;`.
- **Syntax & `NULLIF`:** Zero occurrences of invalid `pg_catalog.nullif(...)` or `pg_catalog.coalesce(...)`. `nullif(pg_catalog.btrim(coalesce(..., '')), '')` is valid PostgreSQL SQL.
- **Payment Mode & Constraints:** `orders.payment_mode` (`text not null default 'demo' check (payment_mode in ('demo', 'razorpay_test'))`) and `private.place_order_atomic` both reject `'live'` in this phase.
- **Payment Tables & Indexes:** `public.payment_attempts` (`order_id -> public.orders(id) on delete cascade`, partial unique index `idx_payment_attempts_active_order` on `(order_id) where status in ('created','pending','authorized')`, unique `razorpay_order_id`, unique `razorpay_payment_id` where not null) and `public.payment_webhook_events` (`event_id unique`, `lease_token uuid`, `locked_until timestamptz`).
- **`transition_razorpay_test_payment`:** Rejects `NULL` or invalid `p_target_status`, locks `public.orders` (`FOR UPDATE`) then `public.payment_attempts` (`FOR UPDATE`), verifies `v_order.payment_mode = 'razorpay_test'`, preserves monotonicity (`captured`/`paid` cannot downgrade), and flags late capture after cancellation without marking `orders.payment_status = 'paid'`.
- **`expire_abandoned_test_orders`:** Filters `payment_mode = 'razorpay_test' and status = 'placed' and payment_status in ('pending','failed') and expires_at < now()`, locks with `FOR UPDATE OF o SKIP LOCKED`, skips `'authorized'`/`'captured'` attempts, restores `product_variants.stock`, cancels `placed` orders, and writes `ORDER_EXPIRED_UNPAID`.

---

## 3. Legacy Checkout Compatibility Report

- **Overload Removal:** Drops 8-arg `public.place_order` (`0011`) and 9-arg `private.place_order_atomic` (`0016`) before creating 9-arg `public.place_order` and 10-arg `private.place_order_atomic` (`p_payment_mode text default null`). Named and positional PostgREST RPC calls resolve unambiguously.
- **`p_is_demo = true` (omitted `p_payment_mode`):** Resolves to `v_mode = 'demo'`, `v_is_demo = true`, `v_expires_at = null`, `payment_status = 'demo'` — **100% identical to legacy `0016` behavior**.
- **`p_is_demo = false` (omitted `p_payment_mode`):** Resolves to `v_mode = 'razorpay_test'`, `v_is_demo = false`, `v_expires_at = now() + interval '30 minutes'`, `payment_status = 'pending'`. Previously `0016` created a non-demo pending order with no `expires_at` or `payment_mode`. Since all currently deployed `1d08768` checkout calls pass `p_is_demo = true`, no deployed caller is adversely affected; any legacy `p_is_demo = false` caller is safely scoped to `razorpay_test` (never `'live'`).
- **Permissions:** `public.place_order` granted to `authenticated` (revoked from `public, anon`); `private.place_order_atomic` restricted to `service_role`.

---

## 4. SQL Integration Test Quality Report (`tests/sql/0018_razorpay_test_mode_db_tests.sql`)

- **Honest Assessment:**
  - Executable as written: Test #1 (`payment_mode = 'live'` check constraint rejection) and Test #3 (`NULL p_target_status` rejection in `service_transition_razorpay_test_payment`).
  - **Template-only (commented-out) in SQL file:** Tests #2 (8-arg & 9-arg `place_order` + `'live'` rejection), #4 (capture vs. cancellation/expiry two-connection `READ COMMITTED`), #5 (two simultaneous `SKIP LOCKED` expiry workers), and #6 (duplicate webhook & stale `lease_token` CAS) are documented step-by-step comments rather than an automated multi-connection runner.
  - **Requirement for Isolated Testing:** During isolated staging execution, Tests #4 and #5 **must** be executed across two genuinely independent PostgreSQL connections (e.g., two `psql` sessions or a two-client `pg` script), not sequentially in one session.

---

## 5. Payment & Inventory Concurrency Review

- **Lock Ordering:** `public.orders` -> `public.payment_attempts` -> `public.product_variants` is consistent across `public.update_order_status`, `private.transition_razorpay_test_payment`, and `private.expire_abandoned_test_orders`.
- **Exact-Once Stock Restoration:** `update_order_status` locks `orders FOR UPDATE` and rejects cancelling an already `cancelled` order; `expire_abandoned_test_orders` uses `FOR UPDATE OF o SKIP LOCKED` and updates `status = 'cancelled' where status = 'placed'`.
- **Runtime Proof Status:** **BLOCKED** — concurrency behavior is verified by static SQL review only and has not been executed against live PostgreSQL.

---

## 6. Security & Permission Review

- Every `SECURITY DEFINER` function (`place_order_atomic`, `place_order`, `update_order_status`, `transition_razorpay_test_payment`, `expire_abandoned_test_orders`, `service_transition_razorpay_test_payment`, `service_expire_abandoned_test_orders`, `service_claim_razorpay_webhook_event`) sets `SET search_path = ''` and qualifies schema/catalog references.
- All three `public.service_*` wrappers revoke `PUBLIC, anon, authenticated` and grant `EXECUTE` exclusively to `service_role`.
- `payment_attempts` RLS restricts `SELECT` to row owner or staff/admin; `payment_webhook_events` RLS restricts `SELECT` to admin; writes occur only via `service_role` or `SECURITY DEFINER` functions.

---

## 7. Test Execution Results & Environment Check

- **Local DB Tools:** `docker`, `psql`, and `postgres` are **not installed** locally. No isolated PostgreSQL runtime is available in this environment.
- `npm run typecheck`: **PASS** (Exit code `0`)
- `npm test`: **PASS** (Exit code `0`, **51/51** mocked & static tests passed, `0` failed, `0` skipped)
- **Database-Level Tests:** **BLOCKED** (requires isolated PostgreSQL / staging execution; mocked tests do not verify PostgreSQL concurrency).

---

## 8. Exact Unresolved Risks

1. **No live PostgreSQL execution yet** for `0018_razorpay_test_mode_payments.sql` (including `READ COMMITTED` two-connection lock contention and `SKIP LOCKED` expiry).
2. **`0018_razorpay_test_mode_db_tests.sql` multi-connection tests** are manual two-session templates and require two real PostgreSQL connections when run against staging.
3. **Production preflight & backup** (`gaevrblykunymdothkoi`) remain unverified as documented in Phases 8C.5 and 8C.6 (`pitr_enabled: false`, `backups: []`, `$env:PROD_DB_URL` unset).

---

## 9. Final Verdict

**`APPROVED FOR ISOLATED TESTING`**

Migration `0018_razorpay_test_mode_payments.sql` is technically sound for isolated PostgreSQL / staging validation. Proceed to isolated database testing with two real PostgreSQL connections before any production review.
