# WHELL Phase 8C.9 — Isolated PostgreSQL Environment Readiness Report

**Project:** `D:\whell-store-updated\whell`  
**Date:** 2027-01-02  
**Final Verdict:** **`BLOCKED`** *(Missing isolated PostgreSQL runtime, `pg` npm driver, and `ISOLATED_TEST_DB_URL`; existing project files left unchanged.)*

---

## 1. Windows Environment Capability Report

| Component | Status | Observed Evidence |
|---|---|---|
| Node.js | **Available** | `v20.20.0` |
| `pg` (node-postgres) in `package.json` | **Missing** | Not listed in `dependencies` or `devDependencies` |
| PostgreSQL Windows Installation | **Missing** | `C:\Program Files\PostgreSQL` absent; no `*postgres*` Windows service |
| `psql` / `postgres` CLI | **Missing** | Not on `PATH` |
| Docker | **Missing** | `docker` not found on `PATH` |
| WSL (`wsl.exe`) | **Present** | `C:\WINDOWS\system32\wsl.exe` |
| Local Postgres Ports (`5432`, `54322`) | **Closed** | `PORT_5432_OPEN=False`, `PORT_54322_OPEN=False` |

---

## 2. Harness Safety & Compatibility Review (`tests/db/*`)

1. **`tests/db/db-safety.mjs`:**
   - Fails closed if `ISOLATED_TEST_DB_URL` is unset.
   - Explicitly aborts if `gaevrblykunymdothkoi` (production) or `obuzcvqfzkgmaicpzzad` (staging) appears in the connection string or `current_database()`.
2. **`tests/db/setup-0018.mjs`:**
   - Applies `supabase/migrations/0001`–`0017` in sorted order followed by `0018_razorpay_test_mode_payments.sql`, then seeds disposable test users (`customer`, `staff`), test product, and multi-size `product_variants` (`UK 8` stock `10`, `UK 9` stock `10`).
   - **Vanilla Postgres Note:** `0001_unified_auth_rbac.sql` requires `anon`, `authenticated`, `service_role` roles, `auth.users`, and `auth.uid()`. A Supabase-compatible local Postgres (e.g., `supabase start`) provides these natively; a vanilla `postgres:17` container requires a pre-`0001` `auth` + role bootstrap shim.
3. **`tests/db/run-0018-integration.mjs`:**
   - Opens two genuinely independent `pg.Client` connections (`connA`, `connB`).
   - Sets `SET LOCAL ROLE authenticated` and `request.jwt.claims` per transaction.
   - Uses real transaction barriers (`BEGIN`, blocking `connB` query on `orders FOR UPDATE`, `COMMIT` on `connA`) and `Promise.all` for simultaneous `SKIP LOCKED` expiry workers.
   - Verifies order status, payment status, attempt status, stock before/after, webhook `lease_token` CAS, and `audit_logs`.
4. **`tests/db/teardown-0018.mjs`:**
   - Deletes only `evt_8c8_%`, `ORD-8C8-%`, and `prod-8c8-test-shoe` test fixtures.

---

## 3. Exact Missing Prerequisites

1. **Isolated PostgreSQL 17 runtime** (choose one):
   - **Option A (Recommended):** PostgreSQL 17 inside WSL2 (`wsl.exe` is already present) or Docker Desktop (`supabase start` / `postgres:17`) on `127.0.0.1:5432`.
   - **Option B:** A newly created disposable Supabase project (separate from `gaevrblykunymdothkoi` and `obuzcvqfzkgmaicpzzad`).
2. **PostgreSQL Node driver:** `npm install --no-save pg`
3. **Environment variable:** `$env:ISOLATED_TEST_DB_URL` pointing to the disposable instance.

---

## 4. Exact PowerShell Execution Guide (Once Prerequisites Are Installed)

```powershell
# 1. Install node-postgres temporarily without modifying package.json
npm install --no-save pg

# 2. Point ONLY to your disposable local/isolated PostgreSQL 17 database
$env:ISOLATED_TEST_DB_URL = "postgresql://postgres:postgres@127.0.0.1:5432/whell_isolated_test"

# 3. Apply 0001-0018.1 and seed disposable test fixtures
node tests/db/setup-0018.mjs

# 4. Run all 9 two-connection PostgreSQL integration scenarios
node tests/db/run-0018-integration.mjs

# 5. Clean up disposable test fixtures
node tests/db/teardown-0018.mjs

# 6. Clear the session variable
Remove-Item Env:ISOLATED_TEST_DB_URL
```

---

## 5. Final Verdict

**`BLOCKED`** — Ready for isolated execution as soon as a disposable PostgreSQL 17 runtime and `pg` driver are provisioned. No database tests have been executed or claimed as passing.
