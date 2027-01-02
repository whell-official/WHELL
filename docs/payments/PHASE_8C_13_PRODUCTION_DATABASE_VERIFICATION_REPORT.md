# WHELL Phase 8C.13 — Final Production Database Verification Report

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase Project:** `gaevrblykunymdothkoi`  
**Date:** 2027-01-02  
**Audit Type:** Strictly Read-Only (Live Supabase SQL Editor Outputs Verified)  
**SQL Query File:** `docs/payments/PHASE_8C_13_READ_ONLY_PRODUCTION_QUERIES.sql`

---

## Final Verdict

**`PRODUCTION BASELINE VERIFIED — COMPATIBLE`**

Every live production check (Queries 1–9B) executed against `gaevrblykunymdothkoi` matches the expected `0001`–`0017` baseline with zero schema drift, zero `is_demo = false` orders, zero dependent `pg_depend` objects blocking overload replacement, and zero `0018` objects present.

*(Note: Production backup/PITR remains unverified per Phase 8C.5 `pitr_enabled: false, backups: []`, and isolated PostgreSQL two-connection concurrency testing per Phase 8C.8 remains `BLOCKED` locally; those are separate pre-execution gates.)*

---

## 1. Evidence Classification

- **Verified from Live Production SQL Results (`gaevrblykunymdothkoi`, 2027-01-02):**
  - **Query 1 (`schema_migrations`):** Exact sequence `0001` through `0017` applied (`0017 media_public_read_privacy_hardening`), zero missing/extra/duplicate versions, `0018` absent.
  - **Queries 2 & 3 (`pg_proc` + `pg_get_functiondef`):**
    - `private.place_order_atomic` (9 args, returns `jsonb`, `owner = postgres`, `SECURITY DEFINER = true`, `search_path = ""`, ACL `{postgres=X/postgres}`) — **identical** to Migration `0016`.
    - `public.place_order` (8 args, returns `jsonb`, `owner = postgres`, `SECURITY DEFINER = true`, `search_path = ""`, ACL `{postgres=X/postgres,authenticated=X/postgres}`) — **identical** to Migration `0011`.
    - `public.update_order_status` (2 args, returns `jsonb`, `owner = postgres`, `SECURITY DEFINER = true`, `search_path = ""`, ACL `{postgres=X/postgres,authenticated=X/postgres}`) — **identical** to Migration `0012`.
  - **Queries 4 & 4b (`routine_privileges` & `has_function_privilege`):**
    - `private.place_order_atomic`: `anon=false`, `authenticated=false`, `service_role=false`, `postgres=true` (protected from direct client execution).
    - `public.place_order` & `public.update_order_status`: `anon=false`, `authenticated=true`, `service_role=false`, `postgres=true`.
  - **Queries 5 & 5b (Historical `public.orders` Classification):**
    - `total_orders = 2`
    - `is_demo_true_count = 2` (`status = 'placed'`, `payment_status = 'demo'`, `2027-01-01 18:15:38` to `2027-01-02 10:31:18`)
    - `is_demo_false_count = 0`
  - **Queries 6, 6b, 7, 8, 8b, 8c (Schema, Constraints, Indexes, Triggers, RLS):**
    - `public.orders` has 14 columns (`id` through `idempotency_key`); `payment_mode` and `expires_at` are absent; `payment_attempts` and `payment_webhook_events` are absent.
    - RLS is enabled (`true`) on `orders`, `order_items`, and `product_variants` with expected policies (`orders_select_own_or_staff`, `order_items_select_own_or_staff`, `variants_anon_read`, `variants_auth_read`, `variants_staff_admin_write`).
    - Triggers `trg_orders_updated_at` and `trg_product_variants_updated_at` are intact.
  - **Queries 9A & 9B (References & `pg_depend`):**
    - `Query 9A`: Only `private.place_order_atomic`, `public.place_order`, and `public.update_order_status` appear in `public`/`private` (`prokind IN ('f', 'p')`).
    - `Query 9B` (`pg_depend`): **0 rows returned** (`Success. No rows returned`) — zero catalog dependencies exist on the target functions.

---

## 2. Historical Order Classification Assessment

- `is_demo_false_count = 0` across all `2` production orders.
- Therefore, Migration `0018`'s backfill (`CASE WHEN is_demo THEN 'demo' ELSE 'razorpay_test' END`) safely classifies both existing production orders as `'demo'` with **zero** risk of misclassifying any historical customer order.

---

## 3. Function Permission & Migration 0018 Compatibility Assessment

- **Overload Replacement Safety:** `pg_depend` returned `0` rows for `public.place_order` (8-arg) and `private.place_order_atomic` (9-arg), confirming dropping and replacing them in `0018.1` (`2F954556BE20C1D58AE616194FE297226AB8C18E5612805BAB21CE0B628004CC`) will not break any database views, triggers, or dependent functions.
- **Deployed App Compatibility:** Deployed `1d08768` calls 8-arg `public.place_order`, which remains compatible after `0018.1` via `p_payment_mode text default null`. Migration `0018.1` must still be applied **before** deploying Phase 8C application code.

---

## 4. Recommended Next Steps

1. Complete isolated PostgreSQL two-connection concurrency validation (`tests/db/run-0018-integration.mjs`) on a disposable PostgreSQL 17 runtime.
2. Take a verified pre-migration `pg_dump` / enable backup on `gaevrblykunymdothkoi` (or explicitly accept recovery risk).
3. Request explicit approval before applying `0018.1`, setting Netlify server-only Razorpay test env vars, or deploying Phase 8C code.
