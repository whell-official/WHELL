# WHELL — Phase 8C.6: Production Database Inspection & Migration Compatibility Audit

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase Project:** `gaevrblykunymdothkoi` (`whell-official's Project`, `eu-west-1`, PostgreSQL `17.12.0.009`, `ACTIVE_HEALTHY`)  
**Production App URL:** `https://stepwhell.netlify.app/`  
**Candidate Migration:** `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` (SHA-256: `5974623A5F052E444FE8717FAB41A9F535610679DB7850276E9E3BBA89920330`)  
**Audit Date:** 2027-01-02  
**Mode:** Read-Only Production Database Audit (No backups created, no DDL/DML executed, no deployment)

---

## Final Verdict

**`BLOCKED — LIVE DATABASE INSPECTION UNAVAILABLE`**

### Exact Missing Access Requirement
- `$env:PROD_DB_URL` is **not configured** in the agent shell (`PROD_DB_URL_SET=False`).
- `npx supabase projects list` and `npx supabase backups list --project-ref gaevrblykunymdothkoi` succeeded via CLI auth, confirming project identity and backup status, but direct read-only PostgreSQL catalog/data inspection of `gaevrblykunymdothkoi` cannot run from the agent shell without `$env:PROD_DB_URL`.
- **Action Required:** Execute the read-only SQL queries in **Section 13** inside the **Supabase Dashboard SQL Editor** for `gaevrblykunymdothkoi` and share the query results (never paste passwords, keys, or connection strings).

---

## 1. Production Identity (Verified via Supabase CLI)

- **Project Reference:** `gaevrblykunymdothkoi`
- **Project Name:** `whell-official's Project`
- **Region:** `eu-west-1`
- **Database Host:** `db.gaevrblykunymdothkoi.supabase.co`
- **PostgreSQL Version:** `17.12.0.009` (`postgres_engine: 17`)
- **Project Status:** `ACTIVE_HEALTHY`

---

## 2. Actual Migration History

- **Live Status in This Session:** **NOT VERIFIED** (blocked by `PROD_DB_URL_SET=False`).
- **Prior Session Evidence (Phase 7F.7, `2027-01-01`):** Owner-supplied SQL Editor output showed `0013`–`0016` in `supabase_migrations.schema_migrations`, followed by `0017` migration repair (`0001`–`0017` aligned). Must be re-verified via Query #1 in Section 13 before applying `0018`.

---

## 3. Actual Database Schema (`orders`, `product_variants`, Payment Tables)

- **Live Status in This Session:** **NOT VERIFIED** (blocked by `PROD_DB_URL_SET=False`).
- **Expected Baseline from Local `0001`–`0017`:**
  - `public.orders`: `id`, `order_number`, `user_id`, `customer_name`, `customer_email`, `customer_phone`, `shipping_address`, `subtotal`, `status`, `payment_status`, `is_demo`, `idempotency_key`, `created_at`, `updated_at`.
  - `public.product_variants`: `id`, `product_id`, `size`, `stock` (`integer >= 0`), `sku`, etc.
  - No `payment_attempts` or `payment_webhook_events` tables exist in `0001`–`0017`.
- **Verification Required:** Run Queries #2, #3, and #5 in Section 13 to confirm zero schema drift.

---

## 4. Function Signatures & Dependencies

- **Live Status in This Session:** **NOT VERIFIED** for `public.update_order_status` and dependencies (blocked by `PROD_DB_URL_SET=False`). Prior 7F.7 evidence confirmed 8-arg `public.place_order` and 9-arg `private.place_order_atomic` (`owner = postgres`, `security_definer = true`, `search_path = ""`).
- **Expected `0018` Replacement & Additions:**
  - Drops: `public.place_order(text, text, text, text, jsonb, jsonb, text, boolean)` and `private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, text, boolean)`.
  - Creates:
    - `private.place_order_atomic(..., p_payment_mode text default null)` (10 args, `service_role` only)
    - `public.place_order(..., p_payment_mode text default null)` (9 args, `authenticated` only)
    - `public.update_order_status(uuid, text)` (`authenticated`, checks `private.has_staff_or_admin_role()`, locks `orders` -> `payment_attempts` -> `product_variants`)
    - `public.service_transition_razorpay_test_payment(...)` (`service_role` only)
    - `public.service_expire_abandoned_test_orders(integer)` (`service_role` only)
    - `public.service_claim_razorpay_webhook_event(...)` (`service_role` only)
- **Verification Required:** Run Query #4 in Section 13.

---

## 5. RLS & Permission Inspection

- **Live Status in This Session:** **NOT VERIFIED** (blocked by `PROD_DB_URL_SET=False`).
- **Verification Required:** Run Query #5 in Section 13 to inspect `pg_tables.rowsecurity`, `pg_policies`, and `information_schema.role_table_grants` on `orders`, `order_items`, `product_variants`, and `audit_logs`.

---

## 6. Historical Order Classification (Critical)

- **Live Status in This Session:** **NOT VERIFIED** (blocked by `PROD_DB_URL_SET=False`).
- **Proposed `0018` Backfill:**
  ```sql
  UPDATE public.orders
  SET payment_mode = CASE WHEN is_demo THEN 'demo' ELSE 'razorpay_test' END
  WHERE payment_mode = 'demo';
  ```
- **Risk Assessment:** If any historical production rows have `is_demo = false` representing real customer orders (not Razorpay test orders), this backfill would misclassify them as `'razorpay_test'`. **Do not approve this backfill until Query #6 in Section 13 confirms `is_demo = false` count is `0` (or every `is_demo = false` row is accounted for).**

---

## 7. Migration 0018 Compatibility (Static Analysis)

- **Function Overloads:** Cleanly drops prior 8-arg/9-arg signatures before creating 9-arg/10-arg signatures and explicitly sets `REVOKE ALL` / `GRANT EXECUTE`.
- **Payment Tables:** `public.payment_attempts` and `public.payment_webhook_events` use `IF NOT EXISTS`, RLS enabled, `SELECT` restricted to owner/staff (`payment_attempts`) and admin (`payment_webhook_events`), and writes restricted to `service_role`/definer RPCs.
- **Public Service Wrappers:** All three `public.service_*` RPCs use `SECURITY DEFINER`, `SET search_path = ''`, argument validation, and `service_role`-only grants.

---

## 8. Payment & Inventory Integrity (Static Analysis)

- Consistent lock hierarchy (`public.orders` -> `public.payment_attempts` -> `public.product_variants`) across `update_order_status`, `transition_razorpay_test_payment`, and `expire_abandoned_test_orders`.
- Paid/captured orders block cancellation without refund; late captures after cancellation log `PAYMENT_CAPTURED_AFTER_CANCELLATION` without setting `orders.payment_status = 'paid'`.
- `expire_abandoned_test_orders` uses `FOR UPDATE OF o SKIP LOCKED` and skips `'authorized'` / `'captured'` attempts.
- Webhook handler verifies raw-body HMAC-SHA256 signature and enforces `lease_token` compare-and-set on `markProcessed` / `markFailed`.

---

## 9. Financial Isolation

- **Static Local Scan:** No SQL GMV, revenue, settlement, GST, TCS, or TDS views exist in `supabase/migrations/*.sql`; Admin `Dashboard.tsx`, `Intelligence.tsx`, and `analytics.ts` read local `useAppStore()` state.
- **Live DB Verification Required:** Run Query #7 in Section 13 to confirm no ad-hoc SQL views or functions referencing `public.orders` were created directly in production outside migrations.

---

## 10. Application Deployment Compatibility

- **Deployed Baseline (`1d08768`):** Calls 8-arg `public.place_order` (`p_is_demo: true`).
- **Safe Deployment Order:**
  1. Apply `0018` **first** (keeps 8-arg calls from `1d08768` working via `p_payment_mode text default null` with zero ambiguous overloads).
  2. Deploy Phase 8C application code **second** (passes 9th arg `p_payment_mode` and introduces `/api/payments/razorpay/*`, `/api/webhooks/razorpay`, `/api/internal/payments/expire-test-orders`).
  - Deploying Phase 8C code before `0018` would break checkout because `orders/route.ts` and `order-service.ts` pass `p_payment_mode`.

---

## 11. Recovery Limitations (Explicit Operational Risk)

- Verified via `npx supabase backups list --project-ref gaevrblykunymdothkoi`:
  - `pitr_enabled: false`
  - `backups: []`
  - `physical_backup_data: {}`
- **Operational Impact:** There is no verified automated point-in-time recovery or completed snapshot if an unexpected failure occurs during or after migration. Forward-fix SQL would be the only recovery mechanism unless a manual `pg_dump` is taken first.

---

## 12. Outstanding Blockers

1. **Live Production DB Inspection Unavailable:** `$env:PROD_DB_URL` is unset in the agent shell; live schema, functions, RLS, historical `is_demo` counts, and custom views/functions on `gaevrblykunymdothkoi` have not been verified in this session.
2. **Unverified Backup / PITR:** Explicitly noted as an accepted operational risk if the owner proceeds without creating a backup.

---

## 13. Read-Only SQL Editor Inspection Pack (Run Manually on `gaevrblykunymdothkoi`)

Execute these read-only queries in the Supabase Dashboard SQL Editor for `gaevrblykunymdothkoi` and paste the results (no secrets):

```sql
-- 1. Migration history
SELECT version, name
FROM supabase_migrations.schema_migrations
ORDER BY version;

-- 2. public.orders schema, constraints, indexes
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'orders'
ORDER BY ordinal_position;

SELECT conname, contype, pg_get_constraintdef(oid) AS def
FROM pg_constraint
WHERE conrelid = 'public.orders'::regclass;

SELECT indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public' AND tablename = 'orders';

-- 3. public.product_variants schema, constraints, triggers
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public' AND table_name = 'product_variants'
ORDER BY ordinal_position;

SELECT conname, contype, pg_get_constraintdef(oid) AS def
FROM pg_constraint
WHERE conrelid = 'public.product_variants'::regclass;

SELECT tgname, pg_get_triggerdef(oid) AS def
FROM pg_trigger
WHERE tgrelid IN ('public.orders'::regclass, 'public.product_variants'::regclass)
  AND NOT tgisinternal;

-- 4. Exact function definitions & grants
SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proconfig, p.proacl
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN ('place_order', 'update_order_status'))
   OR (n.nspname = 'private' AND p.proname = 'place_order_atomic');

SELECT pg_get_functiondef(p.oid)
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN ('place_order', 'update_order_status'))
   OR (n.nspname = 'private' AND p.proname = 'place_order_atomic');

-- 5. RLS, policies, and existing payment tables
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('orders', 'order_items', 'product_variants', 'audit_logs', 'payment_attempts', 'payment_webhook_events');

SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('orders', 'order_items', 'product_variants', 'audit_logs');

-- 6. Historical order classification (CRITICAL for 0018 backfill safety)
SELECT is_demo, status, payment_status, count(*) AS cnt,
       min(created_at) AS earliest, max(created_at) AS latest
FROM public.orders
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;

-- 7. Any views or functions referencing public.orders
SELECT schemaname, viewname
FROM pg_views
WHERE schemaname = 'public' AND definition ILIKE '%orders%';

SELECT n.nspname, p.proname
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public', 'private')
  AND pg_get_functiondef(p.oid) ILIKE '%public.orders%';
```
