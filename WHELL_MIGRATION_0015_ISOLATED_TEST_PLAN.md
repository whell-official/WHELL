# WHELL — Migration 0015 Isolated PostgreSQL Test Plan

**Project:** `D:\whell-store-updated\whell`  
**Target Migration:** [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql)  
**Safety Rule:** Execute **ONLY** in a disposable Supabase project or isolated PostgreSQL 15+ database reconstructed from `0001`–`0014`. **NEVER** connect to `gaevrblykunymdothkoi`.  
**Date:** 2026-12-29  

---

## 1. Prerequisites & Pre/Post Baseline Capture

1. Provision an isolated PostgreSQL 15+ / disposable Supabase database and apply `supabase/migrations/0001_*.sql` through `0014_*.sql` in order.
2. Capture Pre-0015 and Post-0015 snapshots of `pg_constraint`, `pg_policies`, `information_schema.role_table_grants`, `information_schema.columns`, and `information_schema.triggers`.

---

## 2. Migration Execution, Rollback & Second-Run Idempotency

### T1 — Transactional Rollback Verification
- Wrap `0015_dynamic_storefront_foundation_final.sql` in `BEGIN; ... ROLLBACK;` (or raise after Section 6).
- **Expected:** `to_regclass('public.categories')` and `to_regclass('public.homepage_sections')` are `NULL`; `information_schema.columns` matches Pre-0015 baseline.

### T2 — Clean Apply & Section 7 Verification
- Execute `0015_dynamic_storefront_foundation_final.sql` (`BEGIN; ... COMMIT;`).
- **Expected:** Commits cleanly; all **26** columns, **10** single-column FKs, and `CHECK` constraints verified.

### T3 — Second-Run Idempotency Verification
- Re-execute `0015_dynamic_storefront_foundation_final.sql` on the already-migrated isolated DB.
- **Expected:** Exit code `0`, zero duplicate objects.

---

## 3. Supabase Role Identities & RLS Tests

**Important:** `customer`, `staff`, `admin`, and `super_admin` are **application roles in `public.user_roles`**, NOT PostgreSQL roles. All four execute under PostgreSQL role **`authenticated`** with distinct `sub` UUIDs in `request.jwt.claims`.

1. Seed 4 `auth.users` + `public.user_roles` rows (`is_active = true`):
   - `11111111-1111-1111-1111-111111111111` → `'customer'`
   - `22222222-2222-2222-2222-222222222222` → `'staff'`
   - `33333333-3333-3333-3333-333333333333` → `'admin'`
   - `44444444-4444-4444-4444-444444444444` → `'super_admin'`
2. Verify identity & helper resolution before each role test:
   ```sql
   BEGIN;
   SET LOCAL ROLE authenticated;
   SELECT set_config('request.jwt.claims', json_build_object('sub', '<UUID>', 'role', 'authenticated')::text, true);
   SELECT auth.uid(), private.has_staff_or_admin_role(), private.has_admin_role(), private.is_super_admin();
   ```
   - Confirm `auth.uid()` equals `<UUID>` and helpers return the exact expected booleans for each role.
   - For `anon`, use `SET LOCAL ROLE anon;` (no JWT `sub`).
3. Separate **Table Grant** rejections (`permission denied for table`) from **RLS** rejections (`42501` / `0` rows) and **Application** auth checks (`/api/admin/*`). Verify `anon` and `customer` cannot read `hidden`, `draft`, `archived`, or private `media_assets`.

---

## 4. Application-Level Visibility Tests (Next.js Service / API)

Point an isolated Next.js test env at the **isolated** DB:
- `listPublishedProducts()` / `/shop` / `/collections/[slug]`: returns `p_pub` only (excludes `p_unl`, `p_hid`, `p_drf`, `p_arc`).
- `getPublishedProductBySlug('p-unl-slug')` / `/products/p-unl-slug`: returns `p_unl` (`200`).
- `getPublishedProductBySlug('p-hid-slug')` / `/products/p-hid-slug`: returns `null` (`404`).

---

## 5. Independently Repeatable Two-Connection Category Concurrency Tests

### T5a — `READ COMMITTED` Snapshot Visibility Experiment (2 Connections)
**Reset SQL (run before T5a):**
```sql
DELETE FROM public.categories WHERE id IN ('c_root', 'c_a', 'c_b');
INSERT INTO public.categories (id, name, slug, parent_id) VALUES
  ('c_a', 'Category A', 'c-a', NULL),
  ('c_b', 'Category B', 'c-b', NULL);
```
1. **Connection 1:** `BEGIN; SELECT pg_backend_pid(); SHOW transaction_isolation;` → `UPDATE public.categories SET parent_id = 'c_b' WHERE id = 'c_a';` (hold open).
2. **Connection 2:** `BEGIN; SELECT pg_backend_pid(); SHOW transaction_isolation;` → `UPDATE public.categories SET parent_id = 'c_a' WHERE id = 'c_b';`
3. **Observer Connection:** Capture `pg_stat_activity` (`wait_event_type`, `wait_event`, `state`) and `pg_locks` (`locktype = 'advisory'`, `granted`).
4. **Connection 1:** `COMMIT;` (record outcome).
5. **Connection 2:** Unblocks and runs `prevent_category_cycle()`. Record `SQLSTATE` (expected `P0001`), transaction outcome (`ROLLBACK`), and final `SELECT id, parent_id FROM public.categories ORDER BY id;`.
   - **Pass criterion:** Connection 2's inner `WITH RECURSIVE` sees `c_a.parent_id = 'c_b'` and aborts (`c_b.parent_id` remains `NULL`). If a cycle commits, **FAIL** immediately.

### T5b — Explicit Opposite-Order Multi-Statement Deadlock Test (2 Connections)
**Reset SQL (run before T5b):**
```sql
DELETE FROM public.categories WHERE id IN ('c_root', 'c_a', 'c_b');
INSERT INTO public.categories (id, name, slug, parent_id) VALUES
  ('c_root', 'Root', 'c-root', NULL),
  ('c_a', 'Category A', 'c-a', NULL),
  ('c_b', 'Category B', 'c-b', NULL);
```
1. **Connection 1:** `BEGIN; SELECT pg_backend_pid(); UPDATE public.categories SET parent_id = 'c_root' WHERE id = 'c_a';` (hold open), then `UPDATE public.categories SET parent_id = 'c_root' WHERE id = 'c_b';`
2. **Connection 2:** `BEGIN; SELECT pg_backend_pid(); UPDATE public.categories SET parent_id = 'c_root' WHERE id = 'c_b';` (must block on advisory lock before acquiring row lock on `c_b`), then `UPDATE public.categories SET parent_id = 'c_root' WHERE id = 'c_a';`
3. Capture PIDs, `pg_stat_activity`, `pg_locks`, `SQLSTATE`, and final `SELECT id, parent_id FROM public.categories ORDER BY id;`.
   - **Expected:** Zero `40P01` deadlocks; both transactions commit with `c_a.parent_id = 'c_root'` and `c_b.parent_id = 'c_root'`.

---

## 6. Checkout RPC Verification (`public.place_order` / `0010` & `0011`)

Verified from `0010_harden_place_order_atomic.sql` & `0011_harden_place_order_wrapper.sql`:
- `p_is_demo = true` **only** sets `orders.payment_status = 'demo'` and `orders.is_demo = true`. It **does not** bypass `auth.uid()` checks, `published` product checks, `products.price` calculation, `orders`/`order_items` insertion, or `product_variants.stock` decrement (`FOR UPDATE`).
- Execute `public.place_order(...)` as `customer` (`SET LOCAL ROLE authenticated` + `sub` claim) for `qty = 2` on `p_pub` (`price = 7999`, `sale_price = 4999`, `stock = 5`) and verify `subtotal = 15998` and `stock = 3` (test both `p_is_demo := true` and `p_is_demo := false`).

---

## 7. Final Test Execution Checklist

| Test Category | Status | Scope / Notes |
|---|---|---|
| Static SQL review (`0015_dynamic_storefront_foundation_final.sql`) | **PASS** | Completed against `0001`–`0014` |
| Mocked Node tests (`npm run typecheck`, `npm test`) | **PASS** | `0` errors, `36/36` mocked unit tests (not PostgreSQL) |
| Actual PostgreSQL DDL execution (`T1`–`T3`) | **PENDING** | Requires isolated PostgreSQL / disposable Supabase |
| RLS integration tests (Section 3) | **PENDING** | Requires isolated PostgreSQL |
| Two-connection concurrency tests (`T5a`, `T5b`) | **PENDING** | Requires isolated PostgreSQL |
| Checkout integration tests (Section 6) | **PENDING** | Requires isolated PostgreSQL |
