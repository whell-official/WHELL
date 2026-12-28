# WHELL Phase E.1 — Production Checkout and Security Remediation Report

**Project:** WHELL (`C:\Users\Acer\Downloads\whell-store-updated\whell`)
**Supabase Project:** `gaevrblykunymdothkoi`
**Date:** 2026-12-26

---

## 1. Changed Application Files
- `src/app/api/orders/route.ts` — Removed legacy `SESSION_COOKIE` / `userFor()` and `.data/orders.json` persistence; authenticates exclusively via `supabase.auth.getUser()`, validates cart/stock, and calls `supabase.rpc("place_order", ...)`.
- `src/lib/catalog/server.ts` — Removed `addOrder()` and `.data/orders.json` / `.data/catalog.json` writes; `loadCatalog()` distinguishes empty DB results from failed DB queries, logs normalized error codes via `normalizeError()`, and only falls back to local seed data when Supabase is unconfigured or `ALLOW_CATALOG_FALLBACK=true`.
- `src/components/checkout/CheckoutForm.tsx` — Preserved exact checkout UI; generates per-submit `idempotencyKey`, requires `POST /api/orders` to succeed, and displays safe error messages on `401`/`409`/`500` without recording fake local orders.
- `src/stores/auth-store.ts` — Added `syncAdminSessionState()` so `useAppStore.session` and `whell-session` are cleared immediately whenever `load()` resolves `null` or a non-admin role.
- `src/features/auth/AuthProvider.tsx` — Added throttled (15s) `visibilitychange` revalidation alongside the single `onAuthStateChange` listener to catch in-tab role revocations.
- `src/components/admin/AdminApp.tsx` — Renders an explicit `403 · Access revoked` screen with `/login` and `/` links if `authChecked && (!authUser || !isAdminRole(authUser.role))` (never falls back to `LoginGate`).

---

## 2. SQL Migrations Created & Applied (`0005`–`0009`)
All migrations applied cleanly via `supabase db push --yes` and verified with `supabase migration list` (`0001`–`0009` in full local/remote parity):
- `supabase/migrations/0005_checkout_rpc_and_order_hardening.sql`:
  - Added `idempotency_key text` + partial unique index `idx_orders_idempotency_key` on `public.orders`.
  - Revoked broad `UPDATE` on `public.orders` from `authenticated` and dropped `orders_update_staff`.
- `supabase/migrations/0006_private_place_order_atomic.sql`:
  - Hardened `private.place_order_atomic(...)` (`SECURITY DEFINER`, `SET search_path = public, auth, pg_temp`) with `idempotency_key` deduplication (verifying `user_id` ownership), `FOR UPDATE` row locking on `product_variants`, server-side price lookup, and `stock >= 0` enforcement.
- `supabase/migrations/0007_public_place_order_wrapper.sql`:
  - Added narrowly scoped `public.place_order(...)` wrapper (`SECURITY DEFINER`, `SET search_path = public, auth, pg_temp`) that derives `user_id` strictly from `(select auth.uid())` (never accepts `p_user_id`) and delegates to `private.place_order_atomic(...)`.
- `supabase/migrations/0008_public_update_order_status.sql`:
  - Added `public.update_order_status(p_order_id uuid, p_next_status text)` (`SECURITY DEFINER`, `SET search_path = public, auth, pg_temp`) requiring `private.has_staff_or_admin_role()`, locking the order row, preventing transitions out of `cancelled`, restoring `product_variants.stock` atomically on cancellation, and writing an entry to `public.audit_logs`.
- `supabase/migrations/0009_rpc_grants.sql`:
  - Revoked `EXECUTE` on `private.place_order_atomic` from `public, anon, authenticated`.
  - Revoked `EXECUTE` on `public.place_order` and `public.update_order_status` from `public, anon`; granted `EXECUTE` only to `authenticated`.

---

## 3. Tests Executed & Actual Results

| Test | Method | Result |
|---|---|---|
| TypeScript typecheck (`npm run typecheck`) | CLI | **PASS** (exit code `0`) |
| Migration parity (`supabase migration list`) | CLI | **PASS** (`0001`–`0009` matched local & remote) |
| `anon` calling `POST /rest/v1/rpc/place_order` | Live HTTP | **PASS** (`401` — `permission denied for function place_order`) |
| `anon` calling `POST /rest/v1/rpc/update_order_status` | Live HTTP | **PASS** (`401` — `permission denied for function update_order_status`) |
| `anon` calling `PATCH /rest/v1/orders?id=eq....` | Live HTTP | **PASS** (`401` — `permission denied for table orders`) |
| Authenticated customer/staff/admin checkout, duplicate key, rollback, & revocation E2E | Live DB | **NOT TESTED** (per strict rule: no test orders created in production without isolated test identities) |
| Visual UI screenshot comparison | Browser | **NOT TESTED** (no JSX/CSS layout redesign performed) |

---

## 4. Remaining Limitations & Next Step Readiness
- **Guest checkout vs. authenticated checkout:** `POST /api/orders` now strictly requires an authenticated Supabase session (`401` for guests) to enforce `auth.uid()` ownership and RLS isolation. If guest checkout is ever desired, it should use a dedicated signed token or anonymous-auth flow rather than bypassing `auth.uid()`.
- **Command Center write persistence (Phase E.2):** The storefront catalog and checkout now read/write via Supabase Postgres, while Command Center mutations in `useAppStore` still update local state until Phase E.2 wires them to Postgres & Cloudflare R2.

---

## 5. Verdict

**Status:** **READY FOR CLOUDFLARE R2 INTEGRATION (Phase D)** — all Phase C.1 high/medium security findings are remediated in code and live migrations (`0005`–`0009`), with authenticated E2E test execution pending isolated test accounts.
