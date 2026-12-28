# WHELL — FIT RAT Athletic Footwear Platform

WHELL is a full-stack athletic footwear e-commerce platform built with Next.js 15 (App Router), TypeScript, Supabase, Cloudflare R2, and interactive 3D product visualization.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router), React 19, TypeScript
- **Styling & UI:** Tailwind CSS v4, Radix UI, Lucide Icons, GSAP, Motion
- **3D Visualization:** Three.js, React Three Fiber (`@react-three/fiber`), Drei (`@react-three/drei`)
- **State Management:** Zustand
- **Backend & Auth:** Supabase PostgreSQL, Supabase Auth (`@supabase/ssr`, `@supabase/supabase-js`)
- **Object Storage:** Cloudflare R2 via AWS SDK v3 (`@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`)
- **Admin Analytics & Tables:** Recharts, TanStack Table (`@tanstack/react-table`)

---

## Key Features

### Storefront
- Product catalog (`/shop`), collections (`/collections/fit-rat`), and detailed product pages (`/products/[slug]`)
- Interactive 3D footwear viewer and layer explorer
- Cart drawer, checkout flow (`/cart`, `/checkout`, `/order-confirmation`), and wishlist (`/wishlist`)
- Brand story (`/our-story`) and customer support (`/support`)

### Authentication & Role-Based Access Control (RBAC)
- Cookie-based SSR authentication via `@supabase/ssr`
- Email/password authentication and Google OAuth (`/login`, `/register`, `/reset-password`, `/auth/callback`)
- Server-verified roles (`customer`, `staff`, `admin`, `super_admin`) enforced via PostgreSQL RLS and server-side route guards

### Admin Command Center & Secure R2 Media Management
- Dark-mode Admin Command Center accessible from `/account` for authorized staff/admin users (Dashboard, Products, Collections, Inventory, Orders, Returns, Customers, Media Library, 3D Studio, Theme Studio, Website Builder, Intelligence)
- **Direct browser-to-R2 presigned upload pipeline:**
  1. `POST /api/admin/media/upload-url` — validates admin authorization, file metadata, and generates a short-lived presigned PUT URL with a pending DB record (`is_public = false`)
  2. Direct client `PUT` to Cloudflare R2
  3. `POST /api/admin/media/confirm` — verifies object existence, `ContentLength`, and `ContentType` via R2 `HeadObject` before activating
  4. `GET /api/admin/media` & `GET /api/admin/media/[id]/url` — lists assets and issues short-lived presigned GET URLs for authorized private previews
  5. `GET /api/media/public/[id]` — serves explicitly published, active public assets
  6. `DELETE /api/admin/media/[id]` — deletes the R2 object and soft-deletes the database record with audit logging

---

## Getting Started

### Prerequisites
- Node.js 22+ and `npm`
- A Supabase project with migrations applied (`supabase/migrations/0001` through `0014`)
- A Cloudflare R2 bucket (e.g., `whell-products`) with API credentials and CORS configured for your origin

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.local.example` to `.env.local` and fill in your credentials:

```bash
cp .env.local.example .env.local
```

Required variables:

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=YOUR_PUBLISHABLE_KEY

# Cloudflare R2 (Server-only — never prefix with NEXT_PUBLIC_)
R2_ACCOUNT_ID=
R2_BUCKET_NAME=whell-products
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_PUBLIC_URL=https://cdn.example.com
```

> **Security:** Never prefix `R2_*` credentials or Supabase `service_role` keys with `NEXT_PUBLIC_`, and never commit `.env.local`.

### 3. Run Locally

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## Available Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create an optimized production build |
| `npm run start` | Start the production server |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Compile and run the Node test suite (`tests/`) |

---

## Project Structure

```text
├── docs/                  # Architecture and testing reports
├── scripts/               # R2 connectivity verification scripts
├── src/
│   ├── app/               # Next.js App Router pages and API routes
│   ├── components/        # Storefront, 3D viewer, auth, and admin UI components
│   ├── data/              # Catalog, collections, and site data
│   ├── features/          # Auth provider and route guards
│   ├── lib/               # Supabase, R2 storage, media delivery, auth, and validation helpers
│   ├── stores/            # Zustand stores (auth, cart, admin)
│   └── types/             # Shared TypeScript definitions
├── supabase/
│   └── migrations/        # PostgreSQL schema, RBAC, RPC, and media migrations (0001–0014)
└── tests/                 # Automated security, OAuth, and media delivery tests
```
