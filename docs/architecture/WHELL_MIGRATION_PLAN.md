# WHELL Migration & Implementation Plan

> **Approval Gate:** No application code or database schema changes will be applied until this plan is reviewed and approved.

---

## Proposed Phases

### Phase A — Documentation & UI Freeze Baseline
- Finalize `docs/architecture/` design specs (`WHELL_EXISTING_ARCHITECTURE_AUDIT.md`, `RERENDER_ARCHITECTURE_COMPARISON.md`, `WHELL_TARGET_ARCHITECTURE.md`, `WHELL_MIGRATION_PLAN.md`).
- Freeze all UI-sensitive files (`src/app/globals.css`, `src/components/admin/admin.css`, `HomeView`, `ProductView`, `ShopView`, `CartDrawer`, `CheckoutForm`) so zero unintended visual changes occur.

### Phase B — Centralized AuthProvider & Role Guards
- Introduce a single `AuthProvider` (`src/features/auth/AuthProvider.tsx`) wrapping `SiteShell` with one `onAuthStateChange` listener, eliminating duplicate auth checks.
- Add explicit `ProtectedRoute`, `CustomerRouteGuard`, `AdminAuthGate`, `StaffRouteGuard`, and `SuperAdminRouteGuard` helpers.
- Centralize error handling (`src/lib/errors/app-error.ts`) so Auth, DB, Upload, and Checkout errors never leak internal stack traces or secrets.

### Phase C — Supabase Commerce Schema & Atomic Orders (`0002_whell_commerce_schema.sql`)
- Create normalized tables for WHELL footwear: `collections`, `products`, `product_variants` (size + color + SKU + stock), `orders`, `order_items`, `site_settings`, `media_assets`, and `audit_logs`.
- Seed `FIT RAT` (`fr-01`..`fr-04`) idempotently so the storefront and Command Center share one live database.
- Implement atomic `place_order_atomic` Postgres function (server-side price calculation + stock check/decrement + order creation) with RLS isolating customer orders and restricting mutations to authorized roles.

### Phase D — Cloudflare R2 Storage Integration
- Add `src/features/storage/r2.ts` (and/or Supabase Edge Function `secure-upload-url`) using S3-compatible presigned URLs for `.webp`/`.png`/`.jpg`/`.glb` uploads from the Command Center Media Library & 3D Studio.
- Enforce file-type, size, and `admin`/`staff` role verification before issuing presigned URLs; preserve existing `/images/...` URLs.

### Phase E — Connect Storefront & Command Center Services
- Connect `src/lib/catalog/server.ts` and `src/app/api/orders/route.ts` to Supabase Postgres (keeping fallback to static `src/data/*` if DB tables are empty/offline).
- Wire Command Center (`src/stores/admin-store.ts`) product, inventory, order, and website-builder mutations to authenticated server endpoints / Supabase so edits persist across devices and immediately reflect on the storefront.
- Keep `src/components/admin/*` JSX and styling intact.

### Phase F — Testing, Regression & Deployment Setup
- Run `npm run typecheck`, `npm run build`, auth/RBAC/RLS tests, and UI regression checks across desktop & mobile.
- Configure GitHub repo + Cloudflare deployment (`wrangler.jsonc` / `@opennextjs/cloudflare`) and verify production env vars & Supabase redirect URLs.
- Produce `docs/testing/` verification reports.

---

## Credentials Needed Only When Ready for Phases D & F
- **Cloudflare (Phase D & F):** Account ID, R2 Bucket Name, R2 Access Key ID & Secret Access Key, R2 Public URL, and Cloudflare API Token (for Pages/Workers deploy).
- **GitHub (Phase F):** Repository URL to push to.
- **Supabase Custom SMTP (Optional):** SMTP host/port/user/key if >2 auth emails/hour are needed.
