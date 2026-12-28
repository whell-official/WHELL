# WHELL Target Architecture & UI Preservation Baseline

## 1. Non-Negotiable UI Preservation Contract
All existing WHELL storefront and Command Center screens remain visually identical:
- Storefront CSS tokens (`--color-carbon`, `--color-graphite`, `--color-concrete`, `--color-offwhite`, `--color-lime`, `--font-display`, `--font-body`) in `src/app/globals.css` remain untouched.
- Existing storefront routes (`/`, `/shop`, `/collections/fit-rat`, `/products/[slug]`, `/cart`, `/checkout`, `/order-confirmation`, `/wishlist`, `/our-story`, `/support`, `/login`, `/register`, `/reset-password`, `/account`) keep their exact JSX structure, layout, 3D viewer, and responsive breakpoints.
- Existing Command Center UI (`src/components/admin/`) keeps its `.whell-admin` styling, sidebar, `⌘K` palette, 3D Studio, Layer Editor, Theme Studio, and page layouts.

---

## 2. Target Modular Architecture (Next.js 15 App Router + Supabase + Cloudflare)

```text
src/
  app/                          # Next.js App Router pages & API route handlers
  components/                   # Presentation components (UI preserved)
  features/                     # Domain services (business logic separated from UI)
    auth/                       # Centralized AuthProvider, role guards, error mapping
    catalog/                    # Supabase-backed products, collections, themes, 3D metadata
    orders/                     # Server-verified cart, checkout, atomic order & stock RPCs
    storage/                    # Cloudflare R2 presigned upload/delete service
  lib/
    supabase/                   # client.ts, server.ts, middleware.ts, roles.ts, env.ts
    errors/                     # Centralized error normalization & safe user messages
  stores/                       # Zustand client state synchronized with Supabase
  types/                        # Strict TypeScript domain & database types
supabase/
  migrations/                   # Versioned, idempotent Postgres + RLS migrations
  functions/                    # Targeted Deno Edge Functions (where needed)
```

---

## 3. Unified Authentication & Centralized Session Management
- **Single Auth Entry:** `/login` (`AuthForm`) authenticates `customer`, `staff`, `admin`, and `super_admin` without role-selection UI.
- **Centralized `AuthProvider`:** Single `supabase.auth.onAuthStateChange` subscription in root layout/shell replacing ad-hoc fetches, handling token refresh, role revalidation, expired sessions, and unified logout across storefront and Command Center.
- **Role Guards:**
  - `middleware.ts`: `getClaims()` cookie refresh & unauthenticated redirect to `/login?next=...`.
  - Server Components (`src/app/account/page.tsx`): `getUser()` + `fetchVerifiedRole()` from `public.user_roles`.
  - Client/UI Guards: `CustomerRouteGuard`, `AdminAuthGate`, `SuperAdminRouteGuard`, `StaffRouteGuard` for sub-views.

---

## 4. Database, Storage & Deployment Target
- **Postgres (`supabase/migrations/`):**
  - `0001_unified_auth_rbac.sql` (applied): `profiles`, `user_roles`, `private.*` helpers, signup trigger.
  - `0002_whell_commerce_schema.sql` (proposed): `collections`, `products`, `product_variants`, `orders`, `order_items`, `media_assets`, `site_settings`, `audit_logs`, plus `private.place_order_atomic` RPC and strict RLS policies.
- **Object Storage:** Cloudflare R2 bucket (`whell-products`) for `products/`, `product-gallery/`, `product-layers/`, `product-3d/`, `brand-assets/` via authorized presigned URLs, while keeping existing `/images/...` local paths working seamlessly.
- **Hosting & CI:** GitHub repository + Cloudflare (Pages/Workers via `@opennextjs/cloudflare`) with environment secrets isolated to WHELL.
