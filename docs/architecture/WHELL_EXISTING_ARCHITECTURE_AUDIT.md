# WHELL Existing Architecture Audit

**Project Path:** `C:\Users\Acer\Downloads\whell-store-updated\whell`
**Linked Supabase Project:** `gaevrblykunymdothkoi` (`whell-official's Project`)
**Date:** 2026-12-26

---

## 1. Technology Stack & Configuration
- **Framework:** Next.js `15.5.31` (App Router, `images: { unoptimized: true }`, configurable `distDir` in `next.config.mjs`).
- **Language:** TypeScript `5.9.3` (`strict: true`, path alias `@/* -> ./src/*` in `tsconfig.json`).
- **UI & Styling:** Tailwind CSS `4.3.5` (`@tailwindcss/postcss`), custom storefront design tokens in `src/app/globals.css`, scoped Command Center tokens in `src/components/admin/admin.css` (`.whell-admin`), Radix UI primitives, `lucide-react`, `recharts`, `motion`, `gsap`.
- **3D Rendering:** `three`, `@react-three/fiber`, `@react-three/drei`.
- **State Management:** Zustand (`src/stores/auth-store.ts`, `src/stores/cart-store.ts`, `src/stores/admin-store.ts`) + `@tanstack/react-table` for admin product table.
- **Auth & DB Client:** `@supabase/supabase-js` `2.121.0`, `@supabase/ssr` `0.12.7`, `ws` `8.18.0` (Node 20 SSR WebSocket transport).

---

## 2. Routing & UI Inventory

### Public Storefront Routes (`src/app/`)
| Route | View / Handler | Purpose |
|---|---|---|
| `/` | `HomeView` (`HomeDemoSection`, `ProductRow`, `ReviewSection`) | Hero 3D sneaker demo, Login/My Account CTA, featured/new arrivals, reviews |
| `/shop` | `ShopView` | Filterable product catalog |
| `/collections/fit-rat` | `CollectionView` | Drop 001 collection showcase |
| `/products/[slug]` | `ProductView` | Product gallery, 3D viewer, exploded layers, per-product theme |
| `/cart` | `CartView` | Cart management |
| `/checkout` | `CheckoutView` + `CheckoutForm` | Demo checkout & `/api/orders` submission |
| `/order-confirmation` | `ConfirmationView` | Order receipt view |
| `/wishlist` | `WishlistView` | Saved wishlist items |
| `/our-story` | `StoryView` | Brand narrative |
| `/support` | `SupportView` | Customer support |

### Authentication & Protected Routes
| Route | Access | Purpose |
|---|---|---|
| `/login` | Public (redirects signed-in users via `AuthView`) | Shared login/signup/forgot-password UI (`AuthForm`) |
| `/register` | Public (redirects signed-in users via `AuthView`) | Shared registration tab (`AuthForm`) |
| `/reset-password` | Public (recovery session via `/auth/callback`) | New password entry (`ResetPasswordForm`) |
| `/auth/callback` | Public Route Handler | PKCE `exchangeCodeForSession` + OTP `verifyOtp` + role redirect |
| `/account` | **Protected** (`middleware.ts` + `src/app/account/page.tsx`) | `customer` -> `AccountView`; `staff`/`admin`/`super_admin` -> `AdminApp` via `AdminSessionSync` |

### Legacy / Local API Routes
- `src/app/api/auth/[action]/route.ts` — Legacy file-based auth fallback (`.data/accounts.json`) used only when `isSupabaseConfigured()` is false.
- `src/app/api/orders/route.ts` — Validates cart/stock against `loadCatalog()`, writes demo orders to `.data/orders.json`.
- `src/app/media/[name]/route.ts` — Serves local uploads from `.data/uploads` via `src/lib/media/server.ts`.

---

## 3. Existing Design System Tokens (`src/app/globals.css`)
- **Colors:** `--color-carbon: #17191c`, `--color-graphite: #35383d`, `--color-concrete: #e6e7e5`, `--color-offwhite: #f8f8f4`, `--color-lime: #e8ff65`.
- **Typography:** `--font-display: "Barlow Condensed"`, `--font-body: "Inter Variable"`, plus `@fontsource-variable/archivo`, `@fontsource-variable/space-grotesk`.
- **Product-level theming:** `src/lib/themes/index.ts` (`themeToCssVars`, `contrastWarnings` WCAG AA 4.5:1 checker).
- **Admin isolation:** `.whell-admin` class in `src/components/admin/admin.css` with dark/light theme support via `data-admin-theme`.

---

## 4. Existing Database & Auth Inventory
- **Migration:** `supabase/migrations/0001_unified_auth_rbac.sql` (applied & synced in CLI: `Local 0001 | Remote 0001`).
- **Tables in Supabase `public`:**
  - `public.profiles` (`id`, `email`, `full_name`, `phone`, `marketing_updates`, `created_at`, `updated_at`) — RLS enabled, `anon` revoked.
  - `public.user_roles` (`id`, `user_id` UNIQUE, `role` in `customer | staff | admin | super_admin`, `is_active`, `created_at`, `updated_at`) — RLS enabled, `anon` revoked, writes restricted to `private.is_super_admin()`.
- **Non-exposed schema:** `private` (`private.is_super_admin()`, `private.has_admin_role()`, `private.handle_new_user()`).
- **Current Gap:** Product catalog (`src/data/products.ts` / `.data/catalog.json`), orders (`.data/orders.json`), media (`.data/uploads`), and Command Center state (`localStorage` key `whell-command-center-v1`) are **not** yet backed by Supabase Postgres tables or Cloudflare R2.

---

## 5. Security Findings (Current WHELL State)
1. **Strong Cookie-Based Auth & RBAC:** `middleware.ts` uses `supabase.auth.getClaims()` and `src/app/account/page.tsx` uses `supabase.auth.getUser()` + `fetchVerifiedRole()` from `public.user_roles`.
2. **Command Center Persistence Gap:** Once an admin enters `/account`, `AdminApp` reads/writes products, orders, customers, and settings in browser `localStorage` (`admin-store.ts`) rather than Supabase Postgres + RLS.
3. **Demo Checkout Persistence Gap:** `POST /api/orders` writes to local `.data/orders.json` (which will not persist on serverless/edge platforms like Cloudflare Workers/Pages) and has no payment gateway signature verification yet.
4. **Legacy File Auth Fallback:** `src/app/api/auth/[action]/route.ts` and `src/lib/auth/server.ts` remain in the codebase even though Supabase Auth is active.
5. **Client-Side Role Guards Inside AdminApp:** `AdminApp.tsx` checks `can(session, permission)` in memory based on `mapRoleToCommandCenter(verified.role)`, which is fine for UI visibility, but any future Supabase DB mutations must be backed by Postgres RLS / Edge Functions.
