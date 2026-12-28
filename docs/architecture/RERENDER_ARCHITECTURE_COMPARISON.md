# Rerender vs. WHELL Architecture Comparison

**Reference Audit Source:** `C:\Users\Acer\security-audit-skill\rerender` (`run-1/` & `remediation-run-1/` artifacts)

---

## 1. Architectural Comparison Matrix

| Layer | Rerender (Reference) | WHELL (Current) | Recommended Target for WHELL |
|---|---|---|---|
| **Frontend Framework** | Multi-app React SPA (`src/apps/main`, `partner`, `admin`) | Next.js 15 App Router (`src/app/`, `src/components/`) | **Keep Next.js 15 App Router**; organize domain modules cleanly under `src/features/` & `src/lib/` |
| **Session Storage** | Browser `localStorage` | **HttpOnly cookies** via `@supabase/ssr` | **Keep `@supabase/ssr` cookies** (stronger than Rerender's `localStorage`) |
| **Edge / Route Gating** | `netlify/edge-functions/admin-protect.ts` (pass-through) + SPA `AdminAuthGate` | `src/middleware.ts` (`getClaims()`) + Server Component `getUser()` + `public.user_roles` | **Keep server + middleware gating** and add centralized `AuthProvider` + role guards |
| **RBAC Schema** | `admins` table + `public.is_admin()` RPC | `public.user_roles` (`customer`, `staff`, `admin`, `super_admin`) + `private.is_super_admin()` | **Extend `public.user_roles`** with `account_status` / auditability as needed |
| **Backend Execution** | 55 Supabase Edge Functions (Deno) + Postgres RPCs (`place_orders_atomic`) | Next.js Route Handlers (`/api/orders`, `/auth/callback`) | **Supabase Postgres + RLS + targeted Edge Functions / Next.js server routes** for atomic orders, payments, uploads |
| **Object Storage** | Cloudflare R2 (`S3Client`) via `upload-product-image` & `delete-r2-images` | Local `public/images/` + `.data/uploads` | **Cloudflare R2** via presigned URLs / authorized upload endpoint (preserving existing `/images/...` paths) |
| **Payments** | Razorpay (`verify-payment` + `razorpay-webhook` HMAC-SHA256) | Demo checkout (`POST /api/orders`, no payment) | **Server-side order creation (`place_order_atomic`)** + optional Razorpay verification when keys are configured |
| **Deployment** | Netlify (`netlify.toml` + Edge Functions) | Local Node (`npm run dev` / `next start`) | **Cloudflare Workers / Pages** (via `@opennextjs/cloudflare` or Next.js target) + GitHub CI |

---

## 2. Proven Rerender Patterns to Adopt
1. **Atomic Server-Side Order Creation & Stock Deduction (`place_orders_atomic`)**: Never trust client-submitted prices or stock; compute totals and decrement variant stock atomically in Postgres, with `EXECUTE` revoked from `anon`/`authenticated` if invoked only by server/Edge Function.
2. **Database-First RLS Isolation**: Revoke direct `INSERT` on `orders` / `order_items` from customers; enforce `user_id = (select auth.uid())` on customer reads and `private.has_admin_role()` on admin reads.
3. **Cloudflare R2 Object Storage**: Store uploaded product gallery images, 3D `.glb` models, and layer assets in R2 with strict MIME/byte validation, size caps, unique object keys, and server-side authorization.
4. **Hardened Webhook & Payment Verification**: HMAC-SHA256 verification over raw request body + idempotency key to prevent duplicate orders (when Razorpay is enabled).
5. **Centralized `SET search_path` on all `SECURITY DEFINER` Functions**: Always pin `SET search_path = public, auth, pg_temp` in a non-exposed `private` schema.

---

## 3. Rerender Weaknesses & Business Logic to Reject (Do NOT Copy)
1. **Plaintext Passwords in Onboarding Tables**: Never store or email plaintext passwords; use Supabase Auth invite/recovery flows only.
2. **Upload Endpoint IDOR**: Never update a product/asset record using `service_role` without verifying admin/staff authorization in the handler first.
3. **Pass-Through Edge Middleware**: Keep WHELL's real cookie-based `getClaims()` check in `src/middleware.ts` rather than downgrading to a no-op edge check.
4. **Rerender Marketplace Domain Logic**: Do **not** import EcoPoints, partner wallets, `partner_onboarding_requests`, `general_ledger_entries`, `approve_dues_payment`, marketplace commissions, Shiprocket partner routing, or WhatsApp automation tables. WHELL is a direct-to-consumer footwear brand (`FIT RAT` / `DROP 001`).
