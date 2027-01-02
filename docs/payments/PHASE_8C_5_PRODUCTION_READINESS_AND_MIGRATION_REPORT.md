# WHELL — Phase 8C.5: Controlled Production Implementation & Readiness Report

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase Project:** `gaevrblykunymdothkoi` (`whell-official's Project`, `eu-west-1`, PostgreSQL `17.12.0.009`, `ACTIVE_HEALTHY`)  
**Production App URL:** `https://stepwhell.netlify.app/`  
**Candidate Migration:** `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql`  
**Candidate SHA-256:** `5974623A5F052E444FE8717FAB41A9F535610679DB7850276E9E3BBA89920330`  
**Audit Date:** 2027-01-02  
**Mode:** Stage A (Read-Only Preflight) & Stage B (Preparation) — **STOPPED AT STAGE C APPROVAL CHECKPOINT**

---

## Final Verdict

**`BLOCKED — BACKUP/RECOVERY NOT VERIFIED`**

1. **Backup / PITR Blocker (Verified via Supabase CLI):** `npx supabase backups list --project-ref gaevrblykunymdothkoi` returned:
   - `pitr_enabled: false`
   - `backups: []`
   - `physical_backup_data: {}`
   - `walg_enabled: true`
   No completed logical/physical backup snapshot or Point-in-Time Recovery window is verified for `gaevrblykunymdothkoi`. Per Phase 8C.5 safety rules, production DDL must not proceed without an adequate verified backup/recovery mechanism.
2. **Direct SQL Preflight Blocker (`PROD_DB_URL` unset):** `$env:PROD_DB_URL` is not configured in the agent shell (`PROD_DB_URL_SET=False`), preventing live read-only inspection of `public.orders`, `public.product_variants`, `public.update_order_status()`, triggers, indexes, and RLS policies for schema drift against `0001`–`0017`.

---

## 1. Production Environment Identification

- **Supabase Project Ref:** `gaevrblykunymdothkoi` (`db.gaevrblykunymdothkoi.supabase.co`, `eu-west-1`, Postgres `17.12.0.009`)
- **Deployed Git Baseline:** `1d08768` (`feat(auth,perf): Phase 8A legacy auth removal, Phase 8B Batch 1 perf, dedicated /admin route and AccountView`)
- **Local Uncommitted Phase 8C Changes:** `0018_razorpay_test_mode_payments.sql` (in `supabase/migrations_proposed/`), payment routes/libs, `CheckoutForm.tsx`, `AccountView.tsx`, `Commerce.tsx`, `order-service.ts`, `orders/route.ts`, `tests/razorpay-test-mode.test.ts`
- **Local `.env.local`:** Points to `https://gaevrblykunymdothkoi.supabase.co` with `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` and `R2_*` keys set; `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_*`, and `PAYMENT_EXPIRY_CRON_SECRET` are not set locally.

---

## 2. Read-Only Preflight Results

| Check | Status | Evidence |
|---|---|---|
| Supabase CLI Project Identity | **VERIFIED** | `npx supabase projects list` confirmed `gaevrblykunymdothkoi` (`ACTIVE_HEALTHY`, Postgres `17.12.0.009`) |
| Backup & PITR Status | **BLOCKED** | `npx supabase backups list --project-ref gaevrblykunymdothkoi` -> `pitr_enabled: false`, `backups: []`, `physical_backup_data: {}` |
| Prior Migration History (`0001`–`0017`) | **PARTIAL (Prior 7F.7 Evidence)** | Prior owner-supplied SQL Editor & CLI output confirmed `0001`–`0017` applied; live re-query blocked by `PROD_DB_URL_SET=False` |
| Live `orders`, `product_variants`, `update_order_status()` drift | **NOT VERIFIED** | Blocked by `PROD_DB_URL_SET=False`; must run Pre-Migration SQL Pack before approval |

---

## 3. Production Schema Compatibility (Static vs `0001`–`0017`)

- **Function Overloads (F-01 resolved in `0018`):** Drops 8-arg `public.place_order` (`0011`) and 9-arg `private.place_order_atomic` (`0016`) before creating 9-arg `public.place_order` (`authenticated` execute) and 10-arg `private.place_order_atomic` (`service_role` execute).
- **`orders.payment_mode` & `orders.expires_at`:**
  - `payment_mode text not null default 'demo' check (payment_mode in ('demo', 'razorpay_test', 'live'))`
  - Backfill: `update public.orders set payment_mode = case when is_demo then 'demo' else 'razorpay_test' end where payment_mode = 'demo';`
  - **Pre-migration check required:** Confirm whether any existing production `orders` have `is_demo = false` before running backfill so no real customer order is misclassified.
- **New Tables:** `public.payment_attempts` (RLS enabled; `select` for own `user_id` or `private.has_staff_or_admin_role()`; writes `service_role`/definer only) and `public.payment_webhook_events` (RLS enabled; `select` for `private.has_admin_role()` only).

---

## 4. Migration Dependency Analysis

- `public.place_order` (9-arg) -> `private.place_order_atomic` (10-arg) -> `public.orders`, `public.products`, `public.product_variants`, `public.order_items`
- `public.update_order_status` (2-arg) -> `private.has_staff_or_admin_role()`, `public.orders` (`FOR UPDATE`), `public.payment_attempts` (`FOR UPDATE`), `public.product_variants`, `public.audit_logs`
- `public.service_transition_razorpay_test_payment` -> `private.transition_razorpay_test_payment` -> `public.orders` (`FOR UPDATE`), `public.payment_attempts` (`FOR UPDATE`), `public.audit_logs`
- `public.service_expire_abandoned_test_orders` -> `private.expire_abandoned_test_orders` -> `public.orders` (`FOR UPDATE OF o SKIP LOCKED`), `public.payment_attempts` (`FOR UPDATE`), `public.order_items`, `public.product_variants`, `public.audit_logs`
- `public.service_claim_razorpay_webhook_event` -> `public.payment_webhook_events` (`FOR UPDATE`)

---

## 5. Payment & Inventory Integrity

- **Lock Ordering:** Consistent `public.orders` -> `public.payment_attempts` -> `public.product_variants` across `update_order_status`, `transition_razorpay_test_payment`, and `expire_abandoned_test_orders`.
- **Cancellation Protection:** Paid/captured orders reject cancellation until refunded; late webhook capture after order cancellation flags `PAYMENT_CAPTURED_AFTER_CANCELLATION` in `audit_logs` without flipping `orders.payment_status` to `'paid'`.
- **Expiry Protection:** `SKIP LOCKED` + `status in ('authorized', 'captured')` check prevents double stock restoration or expiring paid/authorized orders.

---

## 6. Webhook Security

- Raw body HMAC-SHA256 signature verification (`x-razorpay-signature`) before any DB mutation.
- Atomic claim/reclaim via `public.service_claim_razorpay_webhook_event` (`service_role` only) with `gen_random_uuid()` `lease_token`.
- Conditional `WHERE event_id = ... AND status = 'processing' AND lease_token = ...` on `markProcessed()` and `markFailed()` prevents stale workers from overwriting newer worker results (`409 Stale webhook lease rejected`).

---

## 7. Financial Isolation

- No live SQL GMV, revenue, settlement, GST, TCS, or TDS views exist in `0001`–`0017`; Admin `Dashboard.tsx`, `Intelligence.tsx`, and `analytics.ts` read local `useAppStore()` state.
- `orders.payment_mode` (`'demo' | 'razorpay_test' | 'live'`) enforces database-level separation so `razorpay_test` orders (`is_demo = false`) can never be confused with future `'live'` orders.
- Existing EcoPoints and accounting logic are untouched.

---

## 8. Backup & Recovery Readiness

- **Current Status:** **NOT VERIFIED (`pitr_enabled: false`, `backups: []`, `physical_backup_data: {}`)**.
- **Required Prerequisite Before Migration:**
  1. Take an explicit pre-migration `pg_dump` (schema + data) of `gaevrblykunymdothkoi` (and/or enable Supabase PITR / verified daily physical backup).
  2. Record backup timestamp, file checksum, and restore owner before running `0018`.
- **Recovery Strategy:** Non-destructive forward-fix preferred (preserve `payment_attempts`, `payment_webhook_events`, `orders.payment_mode`, `orders.expires_at`).

---

## 9. Application Compatibility & Deployment Sequence

- **Backward-Compatibility Window:**
  - Applying `0018` **first** keeps the currently deployed app (`1d08768`, calling 8-arg `public.place_order`) **100% operational**, because `0018` drops the old 8-arg overload and defaults the 9th parameter (`p_payment_mode text default null`).
  - Deploying Phase 8C app code **before** `0018` would **break** order placement because `orders/route.ts` and `order-service.ts` pass `p_payment_mode`.
- **Required Order:**
  1. Verify backup + run Stage A read-only SQL preflight on `gaevrblykunymdothkoi`.
  2. Promote & apply `0018` (`supabase/migrations/0018_razorpay_test_mode_payments.sql`).
  3. Run Post-Migration SQL verification.
  4. Configure server-only env vars in Netlify (`SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID=rzp_test_...`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PAYMENT_EXPIRY_CRON_SECRET` — never `NEXT_PUBLIC_`).
  5. Deploy Phase 8C application code to Netlify.
  6. Run controlled Razorpay Test Mode validation.

---

## 10. Production Migration Execution Plan (Stage B — Do Not Execute Without Approval)

### A. Pre-Migration Read-Only SQL Checks (Run in SQL Editor or via `--db-url "$env:PROD_DB_URL"`)
```sql
-- 1. Verify migrations 0013..0017
SELECT version, name FROM supabase_migrations.schema_migrations WHERE version >= '0013' ORDER BY version;

-- 2. Check existing orders.is_demo distribution (ensure no unexpected non-demo live orders)
SELECT is_demo, status, payment_status, count(*) FROM public.orders GROUP BY 1, 2, 3 ORDER BY 1, 2, 3;

-- 3. Snapshot current place_order / place_order_atomic / update_order_status signatures
SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args,
       pg_get_userbyid(p.proowner) AS owner, p.prosecdef, p.proconfig, p.proacl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN ('place_order', 'update_order_status'))
   OR (n.nspname = 'private' AND p.proname = 'place_order_atomic');
```

### B. Migration Application (After Backup + Explicit Approval)
1. Confirm SHA-256 of `0018_razorpay_test_mode_payments.sql` equals `5974623A5F052E444FE8717FAB41A9F535610679DB7850276E9E3BBA89920330`.
2. Move `supabase/migrations_proposed/0018_razorpay_test_mode_payments.sql` to `supabase/migrations/0018_razorpay_test_mode_payments.sql`.
3. Apply via `npx supabase db push --db-url "$env:PROD_DB_URL"` (never `--linked`).

### C. Post-Migration Verification Queries
```sql
-- 1. Confirm 0018 applied
SELECT version, name FROM supabase_migrations.schema_migrations WHERE version = '0018';

-- 2. Confirm zero duplicate overloads and exact grants
SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args, p.proacl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.proname IN (
  'place_order', 'place_order_atomic', 'update_order_status',
  'service_transition_razorpay_test_payment', 'service_expire_abandoned_test_orders',
  'service_claim_razorpay_webhook_event'
)
ORDER BY 1, 2;

-- 3. Confirm payment_attempts & payment_webhook_events RLS + columns
SELECT tablename, rowsecurity FROM pg_tables
WHERE schemaname = 'public' AND tablename IN ('orders', 'payment_attempts', 'payment_webhook_events');
```

---

## 11. Production Test-Mode Validation Plan (Post-Approval Only)

1. Place a controlled Razorpay test order (`rzp_test_...` only; dedicated test account; never real customer orders).
2. Verify `payment_attempts` row created (`mode = 'test'`, `orders.payment_mode = 'razorpay_test'`).
3. Complete test payment -> verify server-side signature check and `orders.payment_status = 'paid'`.
4. Replay duplicate webhook -> verify `200 { ok: true, duplicate: true }` with no double mutation.
5. Test failed payment, cancellation protection, expiry stock restoration, and financial isolation (`payment_mode = 'razorpay_test'`).

---

## 12. Outstanding Blockers

1. **No verified production backup/PITR** (`npx supabase backups list --project-ref gaevrblykunymdothkoi` returned `pitr_enabled: false`, `backups: []`).
2. **`$env:PROD_DB_URL` not configured** in agent shell, blocking live Stage A read-only schema-drift queries.

---

## 13. Exact Operations Requiring Explicit User Approval

Nothing below will be executed without your explicit approval:
1. Providing/running Stage A read-only SQL preflight on `gaevrblykunymdothkoi` and taking a verified `pg_dump` / PITR backup.
2. Promoting and applying `0018_razorpay_test_mode_payments.sql` to `gaevrblykunymdothkoi`.
3. Adding `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `PAYMENT_EXPIRY_CRON_SECRET` to Netlify.
4. Pushing/deploying Phase 8C application code to Netlify (`https://stepwhell.netlify.app/`).
5. Configuring any scheduled job for `/api/internal/payments/expire-test-orders`.
