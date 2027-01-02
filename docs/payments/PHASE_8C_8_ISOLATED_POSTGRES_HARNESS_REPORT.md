# WHELL Phase 8C.8 — Isolated PostgreSQL Validation Harness Report

**Project:** `D:\whell-store-updated\whell`  
**Date:** 2027-01-02  
**Final Verdict:** **`BLOCKED`** *(Isolated PostgreSQL runtime and `pg` driver are not available locally; production and staging remain untouched.)*

---

## 1. Migration Identity Verification

- **File:** `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql`
- **SHA-256:** `2F954556BE20C1D58AE616194FE297226AB8C18E5612805BAB21CE0B628004CC` (matches Phase 8C.7 report)
- **Exact Line Count:** `788` lines
- **`idx_payment_attempts_active_order` Predicate Resolution (lines 58–60):**
  ```sql
  create unique index if not exists idx_payment_attempts_active_order
    on public.payment_attempts (order_id)
    where status in ('created', 'pending', 'authorized', 'captured');
  ```
  **Confirmed:** `'captured'` **IS** included in `idx_payment_attempts_active_order`, enforcing at most one active or captured payment attempt per order.

---

## 2. Isolated PostgreSQL Availability & Prerequisites

- `docker`, `psql`, and `postgres` are **not installed** in this environment.
- `pg` (node-postgres) is **not installed** in `package.json`.
- `ISOLATED_TEST_DB_URL` is **not set**, and connecting to production (`gaevrblykunymdothkoi`) or staging (`obuzcvqfzkgmaicpzzad`) is explicitly prohibited.
- **Exact Prerequisites to Unblock Execution:**
  1. Start a disposable local PostgreSQL 17 instance (e.g., Docker `postgres:17`) or isolated disposable DB (never `gaevrblykunymdothkoi` or `obuzcvqfzkgmaicpzzad`).
  2. Install `pg` (`npm install --no-save pg`) and set `$env:ISOLATED_TEST_DB_URL`.
  3. Run:
     - `node tests/db/setup-0018.mjs`
     - `node tests/db/run-0018-integration.mjs`
     - `node tests/db/teardown-0018.mjs`

---

## 3. Executable Two-Connection Harness Files Created

- `tests/db/db-safety.mjs` — Refuses to run unless `ISOLATED_TEST_DB_URL` is set and explicitly blocks `gaevrblykunymdothkoi` and `obuzcvqfzkgmaicpzzad`.
- `tests/db/setup-0018.mjs` — Applies `0001`–`0018.1` and seeds disposable customer/staff users, test product, and multi-size `product_variants` (`UK 8` stock `10`, `UK 9` stock `10`).
- `tests/db/teardown-0018.mjs` — Cleans up all `ORD-8C8-%` orders, `evt_8c8_%` webhook events, `audit_logs`, and test product/variants.
- `tests/db/run-0018-integration.mjs` — Opens two genuinely independent PostgreSQL connections (`connA`, `connB`) with `SET LOCAL ROLE authenticated` / `request.jwt.claims` and transaction barriers (`BEGIN` / concurrent blocking query / `COMMIT`).

---

## 4. Scenario Status Matrix (All 9 Required Scenarios)

| # | Scenario | Harness Implemented | Execution Status |
|---|---|---|---|
| 1 | Eight-argument checkout compatibility | Yes (`run-0018-integration.mjs`) | **BLOCKED** (No isolated PostgreSQL runtime) |
| 2 | Nine-argument Razorpay test checkout | Yes (`run-0018-integration.mjs`) | **BLOCKED** (No isolated PostgreSQL runtime) |
| 3 | Rejection of `live` payment mode | Yes (`run-0018-integration.mjs`) | **BLOCKED** (No isolated PostgreSQL runtime) |
| 4 | Capture vs. cancellation (two-connection `FOR UPDATE`) | Yes (`run-0018-integration.mjs`) | **BLOCKED** (No isolated PostgreSQL runtime) |
| 5 | Capture vs. expiry | Yes (`run-0018-integration.mjs`) | **BLOCKED** (No isolated PostgreSQL runtime) |
| 6 | Two simultaneous expiry workers (`SKIP LOCKED`) | Yes (`run-0018-integration.mjs`) | **BLOCKED** (No isolated PostgreSQL runtime) |
| 7 | Duplicate webhook delivery | Yes (`run-0018-integration.mjs`) | **BLOCKED** (No isolated PostgreSQL runtime) |
| 8 | Stale webhook `lease_token` rejection | Yes (`run-0018-integration.mjs`) | **BLOCKED** (No isolated PostgreSQL runtime) |
| 9 | Multiple order items & exact-once stock restoration | Yes (`run-0018-integration.mjs`) | **BLOCKED** (No isolated PostgreSQL runtime) |

---

## 5. Final Verdict

**`BLOCKED`**

The executable two-connection PostgreSQL integration harness is ready in `tests/db/`, but live PostgreSQL execution could not run because no isolated PostgreSQL instance or `pg` driver is available locally. Do not claim concurrency validation or production readiness until all 9 scenarios execute and pass against an isolated PostgreSQL database.
