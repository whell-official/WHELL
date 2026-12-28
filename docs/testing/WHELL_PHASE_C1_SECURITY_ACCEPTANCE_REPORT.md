# WHELL Phase C.1 — Post-Migration Security and Integration Acceptance Report

**Audit Type:** Read-Only Security & Integration Acceptance Audit
**Supabase Project Reference:** `gaevrblykunymdothkoi`
**Migrations Audited:** `0001_unified_auth_rbac.sql`, `0002_whell_commerce_schema.sql`, `0003_place_order_atomic.sql`, `0004_seed_fit_rat.sql`
**Date:** 2026-12-26

---

## 1. Authentication Audit Results

| Check | Status | Evidence |
|---|---|---|
| Single `onAuthStateChange` listener | **PASS** | `src/features/auth/AuthProvider.tsx:20` is the only `onAuthStateChange` subscription in `src/`, mounted once in `src/components/layout/SiteShell.tsx`. |
| Middleware JWT verification (`getClaims`) | **PASS** | `src/lib/supabase/middleware.ts:40` uses `supabase.auth.getClaims()` (never `getSession()`) and redirects unauthenticated `/account` requests to `/login?next=/account`. |
| Server-side verification (`getUser`) | **PASS** | `src/app/account/page.tsx` calls `supabase.auth.getUser()` and `fetchVerifiedRole()` from `public.user_roles`. |
| Role resolution from trusted DB | **PASS** | `src/lib/supabase/roles.ts` queries `public.user_roles` (`eq('user_id', userId)`) and fails closed if missing or `is_active = false`. |
| Secret / `service_role` exposure scan | **PASS** | `Select-String` across `src/` confirmed zero `service_role` keys or `SUPABASE_SERVICE` variables in frontend or `NEXT_PUBLIC_*` code. |
| Role revocation mid-session in Command Center | **FAIL (Medium)** | `AdminSessionSync.tsx` hydrates `useAppStore.session` on `/account` mount; if `user_roles` is revoked while `/account` stays open in-tab without reload, `useAppStore` is not automatically cleared until next navigation/refresh. |
| Legacy auth in `POST /api/orders` | **FAIL (High)** | `src/app/api/orders/route.ts:39` still resolves `owner` from legacy `SESSION_COOKIE` + `userFor()` (`src/lib/auth/server.ts`) instead of Supabase Auth (`supabase.auth.getUser()`). |
| Multi-role live auth tests (`customer`/`staff`/`admin`/`super_admin`/disabled) | **NOT TESTED** | No isolated test accounts were created/mutated in this read-only audit. |

---

## 2. Database Schema Audit Results

| Check | Status | Evidence |
|---|---|---|
| Local vs Remote migration parity | **PASS** | `supabase migration list` returned `0001 | 0001`, `0002 | 0002`, `0003 | 0003`, `0004 | 0004`. |
| Expected tables & constraints | **PASS** | `0001` & `0002` define `profiles`, `user_roles`, `collections`, `products`, `product_variants`, `site_settings`, `orders`, `order_items`, `media_assets`, `audit_logs` with FKs, unique keys, indexes, and `CHECK (stock >= 0)`. |
| `order_items` variant FK integrity | **PASS (Note)** | `order_items.product_id` has FK to `public.products(id)` (`on delete restrict`), and `size` is validated by `place_order_atomic` against `product_variants(product_id, size)`. |

---

## 3. RLS Security Audit Results

| Table | `anon` Live Check | Policy Assessment | Status |
|---|---|---|---|
| `collections` | `GET` -> `200` | `status = 'published'` for `anon`/`authenticated`; `private.has_admin_role()` for writes. | **PASS** |
| `products` | `GET` -> `200` | `status = 'published'` for `anon`/`authenticated`; `private.has_admin_role()` for writes. | **PASS** |
| `product_variants` | `GET` -> `200` | Filtered by parent product `status = 'published'`; `private.has_staff_or_admin_role()` for writes. | **PASS** |
| `site_settings` | `GET` -> `200` | Public read; `private.has_admin_role()` for writes. | **PASS** |
| `orders` | `GET` -> `401` | `anon` revoked; `INSERT`/`DELETE` revoked; `SELECT` isolated to `auth.uid() = user_id` or staff/admin. **Gap:** `orders_update_staff` allows updating any column (`subtotal`, `payment_status`), not just `status`. | **PASS WITH FINDING** |
| `order_items` | `GET` -> `401` | `anon` revoked; `INSERT`/`UPDATE`/`DELETE` revoked from `authenticated`; `SELECT` isolated to order owner or staff/admin. | **PASS** |
| `media_assets` | `GET` -> `401` | `anon` revoked; `staff` read, `admin` write. | **PASS** |
| `audit_logs` | `GET` -> `401` | `anon` revoked; `admin` read, `staff` insert. | **PASS** |
| `profiles` | `GET` -> `401` | `anon` revoked; own `SELECT`/`UPDATE`, `admin` `SELECT`. | **PASS** |
| `user_roles` | `GET` -> `401` | `anon` revoked; own `SELECT`, `admin` `SELECT`, `super_admin`-only writes. | **PASS** |
| Authenticated role-matrix execution | **NOT TESTED** | Blocked by read-only constraint (no test identities provisioned). | **NOT TESTED** |

---

## 4. Atomic Order RPC Audit (`private.place_order_atomic`)

| Check | Status | Evidence |
|---|---|---|
| `SECURITY DEFINER` + fixed `search_path` | **PASS** | Defined in non-exposed `private` schema with `set search_path = public, auth, pg_temp`. |
| Not exposed to `anon` on PostgREST | **PASS** | `POST /rest/v1/rpc/place_order_atomic` returned `404 PGRST202`. |
| Server-side pricing & `FOR UPDATE` stock lock | **PASS** | `0003_place_order_atomic.sql` locks `public.product_variants` row `FOR UPDATE`, verifies `status = 'published'`, `qty` `1..5`, and computes `v_subtotal` from `public.products.price`. |
| `p_user_id` ownership binding | **FAIL (Medium)** | `place_order_atomic` accepts `p_user_id uuid` as an argument rather than deriving `(select auth.uid())` — safe only while kept in `private` and called by trusted server code; must derive from `auth.uid()` if ever exposed to `authenticated`. |
| Checkout integration (`POST /api/orders`) | **FAIL (High)** | `src/app/api/orders/route.ts` does **not** invoke `place_order_atomic`; it still writes to `.data/orders.json` via `addOrder()`. |
| Discount / shipping / idempotency | **NOT IMPLEMENTED** | `place_order_atomic` handles `subtotal` only (no `discount`/`shipping` columns yet) and relies on `order_number` unique constraint rather than `ON CONFLICT` idempotent return. |

---

## 5. Catalogue Integration Audit (`src/lib/catalog/server.ts`)

| Check | Status | Evidence |
|---|---|---|
| Published filtering, variants, stock, themes, `site_settings` | **PASS** | `loadCatalog()` queries `products` (`status = 'published'`), `product_variants`, and `site_settings` (`id = 'default'`). |
| `FIT RAT` seed integrity | **PASS** | Live `GET /rest/v1/products` and `collections` returned `fr-01`..`fr-04` and `fit-rat`. |
| Production order fallback safety | **FAIL (High)** | `addOrder()` in `src/lib/catalog/server.ts` writes orders and stock decrements to local `.data/orders.json` and `.data/catalog.json`, which will fail/lose data on serverless platforms (e.g. Cloudflare Workers/Pages). |

---

## 6. UI Regression & Build Audit

| Check | Status | Evidence |
|---|---|---|
| TypeScript typecheck (`npm run typecheck`) | **PASS** | Passed with exit code `0` after Phase C. |
| Visual screenshot comparison (desktop/mobile) | **NOT TESTED** | No browser/Playwright screenshot run was executed in this read-only audit; zero JSX/CSS changes were made to storefront or Command Center UI files in Phases B & C. |

---

## 7. Prioritized Findings & Recommended Fixes

### Critical Findings
- None.

### High-Risk Findings
1. **`POST /api/orders` writes to local JSON instead of `place_order_atomic` & uses legacy `SESSION_COOKIE`**:
   - **Fix (Phase E):** Update `src/app/api/orders/route.ts` to authenticate via `supabase.auth.getUser()` and persist orders through a server-only RPC wrapper calling `private.place_order_atomic(...)` (never `.data/orders.json`).

### Medium-Risk Findings
1. **`orders_update_staff` policy allows updating any column on `public.orders`**:
   - **Fix:** Restrict `UPDATE` on `public.orders` for `authenticated` to `status` only (`REVOKE UPDATE ON public.orders FROM authenticated; GRANT UPDATE (status) ON public.orders TO authenticated;`), or route status transitions through a `private` RPC.
2. **In-tab role revocation not pushed to `useAppStore.session`**:
   - **Fix:** Clear `useAppStore.setState({ session: null })` when `useAuth` detects `user === null` or `!isAdminRole(user.role)` during `TOKEN_REFRESHED` / `load()`.
3. **`loadCatalog()` silent fallback masking DB outages in production**:
   - **Fix:** Log structured errors via `normalizeError()` when Supabase fails while `isSupabaseConfigured()` is true.

---

## 8. Final Verdict

**Verdict: `ACCEPTED WITH CONDITIONS`**

Phases B & C established a verified, RLS-protected Supabase schema, atomic stock-locking RPC, zero secret exposure, and live storefront catalog loading. Before production deployment, complete **Phase E** to:
1. Route `POST /api/orders` through `private.place_order_atomic` (removing `.data/orders.json` persistence).
2. Restrict `orders` `UPDATE` to `status` only.
3. Execute authenticated positive/negative RLS tests across `customer`, `staff`, `admin`, and `super_admin` test accounts plus visual UI regression checks.
