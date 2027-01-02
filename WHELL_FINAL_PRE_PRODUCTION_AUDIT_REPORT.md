# WHELL — Final Pre-Production Security, Functionality & Deployment Readiness Audit Report

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase Project:** `gaevrblykunymdothkoi`  
**Cloudflare R2 Bucket:** `whell-products`  
**Target Production Domain:** `https://whell.in`  
**Audit Date:** 2027-01-01  
**Mode:** Strictly Read-Only Forensic Audit (Zero source, DB, R2, or credential mutations)

---

## Final Deployment Verdict

**`NOT READY — REMEDIATION REQUIRED`**

While the core storefront, Supabase Auth + RBAC, RLS + database migrations (`0001`–`0017`), R2 + GLB media security, and Phase 7G/7G.3 caching are well-hardened and pass `typecheck`, `40/40` unit tests, and `next build`, **five blocking issues** prevent launching to real paying customers:
1. Checkout (`POST /api/orders`) hardcodes `p_is_demo: true` with no live payment gateway.
2. GST (CGST/SGST/IGST/UGST), TCS/TDS, Chart of Accounts, double-entry ledger, and partner payable/settlement accounting are not implemented.
3. Most Admin Command Center modules still persist to browser `localStorage` (`useAppStore`) instead of Supabase.
4. Cloudflare R2 CORS (`whell-products`) rejects `https://whell.in` (`HTTP 403`).
5. Legacy local-disk auth endpoint (`/api/auth/[action]`) remains exposed alongside Supabase Auth.

---

## 1. Executive Summary

| Domain | Status | Summary |
|---|---|---|
| Storefront & Caching (Phase 7G/7G.3) | **PASS** | `React.cache()` + `unstable_cache()` (`300s` TTL), cookie-free anon client, tag revalidation, `loadCatalogFresh()` checkout isolation. |
| Auth, RBAC & Supabase DB (`0001`–`0017`) | **PASS** | Server-side `getUser()` + `user_roles`, `SECURITY DEFINER` + empty `search_path`, `0001`–`0017` synchronized on `gaevrblykunymdothkoi`. |
| R2 & GLB Media Pipeline (Phase 7H) | **PASS (Code) / BLOCKED (Prod CORS)** | Strict MIME/ext/size/key validation, private-by-default confirm, local `/draco/` decoder, explicit publish flow; R2 CORS missing `https://whell.in`. |
| Checkout & Payments | **CRITICAL GAP** | `POST /api/orders` hardcodes `p_is_demo: true`; no payment gateway or webhook verification. |
| Financial, GST & Accounting | **CRITICAL GAP** | No Chart of Accounts, ledger entries, GST split, TCS/TDS, or partner payable/refund accounting. |
| Admin Command Center | **HIGH GAP** | `MediaLibrary`, `Studio3D` GLB upload/publish, and `AdminSessionSync` use Supabase/R2; `Products`, `Commerce`, `Dashboard`, `WebsiteBuilder`, `ThemeStudio`, `Growth`, `Intelligence`, `GalleryManager`, `LayerEditor` still use `localStorage`. |
| Legacy `/api/auth/[action]` | **HIGH GAP** | Writes `.data/accounts.json` on local disk; incompatible with serverless hosting. |

---

## 2. Architecture Overview

- **Framework:** Next.js `15.5.29` (App Router), React `19.3.1`, TypeScript `5.9.3`.
- **Database & Auth:** Supabase PostgreSQL + Supabase Auth SSR (`@supabase/ssr`, HttpOnly cookies, `getClaims()` in middleware, `getUser()` + `fetchVerifiedRole()` server-side).
- **Storage:** Cloudflare R2 (`whell-products`) via `@aws-sdk/client-s3` presigned PUT/GET URLs, tracked in `public.media_assets`.
- **3D Rendering:** Three.js `0.187.0` + `@react-three/fiber` + `@react-three/drei` with local Draco decoders in `public/draco/`.
- **Hosting:** Target Netlify (no `netlify.toml` or `.github/workflows/` committed yet; `main` at `a46ac7a`).

---

## 3. Security Findings Classification

| ID | Severity | Affected File / Endpoint | Evidence & Impact | Blocked? |
|---|---|---|---|---|
| **FIND-01** | **CRITICAL** | `src/app/api/orders/route.ts:118` | Hardcodes `p_is_demo: true` in `supabase.rpc("place_order", ...)`; no payment gateway or signature verification. Real customer orders would be recorded as `demo`. | **Yes** |
| **FIND-02** | **CRITICAL** | Database & `src/lib/services/` | No Chart of Accounts, double-entry ledger, CGST/SGST/IGST/UGST tax calculation, TCS/TDS, partner payables, or refund accounting. | **Yes** |
| **FIND-03** | **HIGH** | `src/components/admin/pages/{Products,Commerce,Dashboard,WebsiteBuilder,ThemeStudio,Growth,Intelligence,GalleryManager,LayerEditor}.tsx` | Persist edits to browser `localStorage` (`useAppStore`/`makeDB`) rather than Supabase via `createAdminRepository`. Admin product/order/CMS edits do not persist to production DB. | **Yes** |
| **FIND-04** | **HIGH** | Cloudflare R2 `whell-products` CORS | Live `OPTIONS` preflight for `Origin: https://whell.in` returned `HTTP 403` (only `http://localhost:3000` returned `204`). Admin uploads from `https://whell.in` will fail. | **Yes** |
| **FIND-05** | **HIGH** | `src/app/api/auth/[action]/route.ts`, `src/lib/auth/server.ts` | Legacy file-based auth writes `.data/accounts.json` on local disk; fails on serverless hosts and creates a parallel auth surface outside Supabase Auth. | **Yes** |
| **FIND-06** | **MEDIUM** | `package.json` (`postcss <=8.5.22`, `next`) | `npm audit --omit=dev` reports 2 vulnerabilities (1 moderate, 1 high in `postcss` via `next`; fix requires breaking upgrade to `next@16.5.3`). | **No** (Evaluate upgrade) |
| **FIND-07** | **LOW** | `src/app/layout.tsx`, Node runtime, `supabase/.temp/` | `metadataBase` unset warning; Node `20.20.0` deprecation warning from `@supabase/supabase-js` (use Node 22+ on Netlify); `supabase/.temp/linked-project.json` untracked locally. | **No** |

---

## 4. Authentication & RBAC Findings
- **Supabase Auth SSR:** `src/lib/supabase/middleware.ts` validates JWTs via `getClaims()` and redirects unauthenticated `/account` requests to `/login`.
- **OAuth & OTP Callback:** `src/app/auth/callback/route.ts` sanitizes `next` via `safeRedirectPath()` and `resolveLoginRedirect()`, preventing open redirects and role escalation.
- **Admin Routes:** `src/app/account/page.tsx` and `src/lib/auth/admin-api.ts` enforce `getUser()` + `fetchVerifiedRole()` server-side (`customer`, `staff`, `admin`, `super_admin`).
- **Secret Scan:** Zero hardcoded `SUPABASE_SERVICE_ROLE`, `service_role`, or `postgresql://` strings found in `src/` or `supabase/migrations/`. `.env*.local` is gitignored.

---

## 5. Supabase Database Findings
- **Migrations `0001`–`0017`:** Synchronized on production `gaevrblykunymdothkoi` (verified in Phase 7F.7).
- **RLS & Privileges:** `0014` hardened `public.media_assets` and `private.*` execution privileges; `0017` enforces `status = 'active' AND is_public = true AND category NOT IN ('admin', 'temporary')` on `media_public_active_read`.
- **Checkout RPCs (`public.place_order`, `private.place_order_atomic`, `public.update_order_status`):** `SECURITY DEFINER`, `SET search_path = ''`, atomic `FOR UPDATE` variant stock locking, server-side `products.price` lookup, idempotency key enforcement, and `0016` `COALESCE` fix verified live.

---

## 6. Checkout & Commerce Findings
- **Strengths:** Authoritative server-side pricing, `FOR UPDATE` stock locking, `1–5` qty bounds, `loadCatalogFresh()` uncached pre-check, idempotency handling (`unique_violation` recovery).
- **Gaps:** `p_is_demo: true` hardcoded (`FIND-01`); no live payment gateway; no shipping/GST calculation or refund/cancellation financial ledger (`FIND-02`).

---

## 7. Financial Integrity Findings
- **Current State:** `public.orders` stores `subtotal` (integer INR) and `payment_status` (`'demo' | 'pending'`).
- **Gaps:** No Chart of Accounts, double-entry journal, GST split (CGST/SGST/IGST/UGST), TCS/TDS, commission, or partner payable/settlement tables or services exist (`FIND-02`).

---

## 8. R2 & GLB Security Findings
- **Upload & Delivery:** `POST /api/admin/media/upload-url`, `PUT` presigned URL, `POST /api/admin/media/confirm`, `GET /api/admin/media/[id]/url`, `PATCH /api/admin/media/[id]`, and `GET /api/media/public/[id]` enforce RBAC, MIME/ext/size (`8 MB` image / `50 MB` GLB), object-key regex, `is_public = false` default, `admin`/`temporary` privacy isolation, and `X-Content-Type-Options: nosniff`.
- **GLB / Draco:** Local `/draco/` decoders in `public/draco/` configured on `GLTFLoader` and `useGLTF`.
- **Live CORS Preflight:** `http://localhost:3000` → `204`; `https://whell.in` → `403` (`FIND-04`).

---

## 9. Storefront Functionality Findings
- Storefront routes (`/`, `/shop`, `/products/[slug]`, `/collections/[slug]`, `/cart`, `/checkout`, `/login`, `/register`, `/our-story`, `/support`, `/wishlist`) build and render cleanly with dynamic Supabase data and Phase 7G.3 caching.
- `Viewer3D` lazy-loads `ModelCanvas` with poster-first rendering.

---

## 10. Admin Command Center Findings
- **Production-wired:** `MediaLibrary`, `Studio3D` (R2 GLB upload + `PATCH /api/admin/media/[id]` publish), `AdminSessionSync`.
- **Local-only (`localStorage`):** `Products`, `Commerce`, `Dashboard`, `WebsiteBuilder`, `ThemeStudio`, `Growth`, `Intelligence`, `GalleryManager`, `LayerEditor` (`FIND-03`).

---

## 11. Performance Findings
- Warm RSC navigation: `86ms–374ms` (`fit-rat-01..04`); warm storefront SSR: `162ms–238ms`; `300s` TTL with immediate tag invalidation on admin mutations and non-duplicate orders; `loadCatalogFresh()` preserved for checkout.
- Cold TLS + PostgREST connection to Supabase remains `~3.6s–4.4s` on initial instance boot.

---

## 12. Deployment Configuration Findings
- No `netlify.toml` or `.github/workflows/` in repository; `NEXT_PUBLIC_SITE_URL` not yet set for `https://whell.in`.
- Node.js 22+ recommended for Netlify builds (`@supabase/supabase-js` deprecation warning on Node 20).

---

## 13. Automated Test & Audit Results
- `npm run typecheck`: **PASS** (`0` errors)
- `npm run test`: **PASS** (`40/40` passed, `0` failed, `0` skipped)
- `npm run build` (Phase 7H verified on unmodified codebase): **PASS** (`exit code 0`, `8/8` static pages)
- `npm audit --omit=dev`: **2 vulnerabilities** (1 moderate, 1 high in `postcss` via `next`)

---

## 14. Recommended Remediation Priorities
1. **P0 (Before taking real customer orders):** Integrate live payment gateway + webhook verification and remove hardcoded `p_is_demo: true` in `POST /api/orders` (`FIND-01`).
2. **P0 (Before financial/tax compliance):** Implement GST (CGST/SGST/IGST/UGST) and double-entry ledger / partner payable accounting (`FIND-02`).
3. **P1 (Before Admin production use):** Migrate remaining Admin Command Center modules from `localStorage` (`useAppStore`) to Supabase via `createAdminRepository` (`FIND-03`), and add `https://whell.in` to R2 `whell-products` CORS (`FIND-04`).
4. **P1 (Security cleanup):** Disable or remove legacy `/api/auth/[action]` + `src/lib/auth/server.ts` (`FIND-05`).
5. **P2 (Ops/Hardening):** Configure Node 22+ and `NEXT_PUBLIC_SITE_URL` on Netlify, set `metadataBase` in `layout.tsx`, and schedule `next` upgrade evaluation (`FIND-06`, `FIND-07`).
