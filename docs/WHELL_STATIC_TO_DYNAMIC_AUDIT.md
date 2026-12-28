# WHELL — Static-to-Dynamic Content & Architecture Audit (Phase A)

**Date:** 2026-12-28  
**Project:** `D:\whell-store-updated\whell`  
**Phase:** Phase 1 / Phase A — Complete Static Content Audit (Read-Only)  
**Scope:** Full repository inspection prior to schema, service, and storefront migration.

---

## 1. Executive Summary

WHELL already has a **partially dynamic** foundation in Supabase (`0001`–`0014` migrations) and Cloudflare R2 (`media_assets` + presigned upload/confirm/delivery APIs), but significant business content and admin state still live in static TypeScript files, `localStorage` seeds, and hardcoded React arrays:

1. **Storefront Catalog (`src/lib/catalog/server.ts` & `src/lib/products/index.ts`):**
   - `products`, `product_variants`, and `site_settings` are queried from Supabase when configured, **but** `src/data/products.ts` and `src/data/site.ts` remain embedded as fallbacks.
   - `collections` is **not** queried from `public.collections` in `loadCatalog()` — `HomeView`, `ShopView`, `ProductCard`, `src/lib/products/index.ts`, and `src/app/collections/fit-rat/page.tsx` still import `src/data/collections.ts`.
   - There is no dynamic `/collections/[slug]` route; only a hardcoded `/collections/fit-rat` page exists.
   - `public.categories` does not exist yet (`category` is a free-text column on `public.products`).

2. **Product & Collection Media (`public/images/` & `src/data/products.ts`):**
   - Product `images` and `posterUrl` in `src/data/products.ts`, `src/lib/admin/data.ts`, and `0004_seed_fit_rat.sql` point to local `/images/products/fit-rat-01..04.webp` and `/images/collection-fit-rat.webp` instead of R2-backed `public.media_assets` records.
   - `public.media_assets` already supports `product_id`, `collection_id`, `category`, `status`, and `is_public`, and `/api/media/public/[id]` + `/api/admin/media/[id]/url` are implemented, but storefront products/collections are not yet linked to `media_assets` rows.

3. **Homepage CMS, Navigation, Footer & Editorial Views:**
   - `HomeView.tsx` hardcodes the `why` ("Why Whell?") and `built` ("Built with intention") sections and fixes section order.
   - `SiteHeader.tsx` and `SiteFooter.tsx` hardcode top-level navigation and footer columns instead of reading from `site_settings` / CMS tables.
   - `ReviewSection.tsx`, `StoryView.tsx`, and `SupportView.tsx` contain static copy/reviews.

4. **Admin Command Center (`src/lib/admin/data.ts` & `src/stores/admin-store.ts`):**
   - While **Media Library** (`Admin.tsx`) is wired to live `/api/admin/media*` + R2 + Supabase, the rest of the Admin Command Center (`Products`, `Collections`, `Inventory`, `Orders`, `Customers`, `Returns`, `ThemeStudio`, `WebsiteBuilder`) still seeds from `makeDB()` in `src/lib/admin/data.ts` persisted to browser `localStorage` (`whell-command-center-v1`).

5. **Checkout & Auth (Preserve):**
   - `src/app/api/orders/route.ts` uses atomic PostgreSQL RPC (`place_order_atomic`) with authoritative DB pricing and stock validation.
   - `@supabase/ssr` + `src/middleware.ts` + `public.user_roles` handle RBAC (`customer`, `staff`, `admin`, `super_admin`). These must be preserved untouched.

---

## 2. Static Content Dependency Audit Matrix

| File | Current implementation | Content type | Target storage | Required migration | Dependency impact | Risk |
|---|---|---|---|---|---|---|
| `src/data/products.ts` | Static `products` array (4 FIT RAT items, prices, stock, features, themes) | Product catalog & fallback | Supabase (`products`, `product_variants`) | No (schema exists; verify fields) | `src/lib/catalog/server.ts`, `src/lib/products/index.ts` | Medium |
| `src/data/collections.ts` | Static `collections` array (`fit-rat`, description, image) | Collection metadata | Supabase (`collections`) | No (table exists; add sort/SEO if needed) | `HomeView`, `ShopView`, `ProductCard`, `CollectionView`, `app/collections/fit-rat` | Medium |
| `src/data/site.ts` | Static `site` object (announcement, hero, tagline, positioning, featured IDs) | Global site & homepage copy | Supabase (`site_settings` / homepage CMS) | Yes (extend `site_settings` or add homepage sections) | `SiteFooter`, `HomeDemoSection`, `HomeView`, `CatalogHydrator` | Low |
| `public/images/products/fit-rat-01..04.webp` | Local static WebP files | Product images | Cloudflare R2 + `public.media_assets` | No (`media_assets` exists) | `ProductCard`, `ProductGallery`, `Viewer3D`, `CartLine`, `Products.tsx`, `Dashboard.tsx` | Medium |
| `public/images/collection-fit-rat.webp` | Local static WebP file | Collection banner image | Cloudflare R2 + `public.media_assets` | No (`media_assets` exists) | `HomeView`, `CollectionView` | Low |
| `src/lib/catalog/server.ts` | Hybrid: queries `products`, `product_variants`, `site_settings`; omits `collections`; falls back to static defaults | Server data loader | Supabase (`collections`, `products`, `categories`, `media_assets`) | Yes (expand queries, remove static fallback in prod) | All Server Components & `CatalogHydrator` | High |
| `src/lib/products/index.ts` | Module-level `catalog` singleton + static `collections` import | Storefront data accessor | Centralized data services | No | `HomeView`, `ShopView`, `ProductView`, `ProductCard`, `CartLine` | Medium |
| `src/app/collections/fit-rat/page.tsx` | Static route hardcoded to `collections[0]` | Collection page | Dynamic `/collections/[slug]` + Supabase | No | Collection browsing & SEO | Medium |
| `src/app/products/[slug]/page.tsx` | Dynamic route using `loadCatalog()`, minimal `generateMetadata` (title only) | Product detail & SEO | Supabase + dynamic OG/canonical/JSON-LD | No | Product detail pages & SEO | Low |
| `src/components/views/HomeView.tsx` | Dynamic product rows + static `why` & `built` arrays + hardcoded section order | Homepage sections & copy | Supabase Homepage CMS (`homepage_sections` / `site_settings`) | Yes (homepage sections schema) | Storefront `/` | Medium |
| `src/components/home/HomeDemoSection.tsx` | Reads `getSite()` for hero copy + `getHomeDemo()` | Hero banner & 3D showcase | Supabase (`site_settings` / hero config) | No | Storefront `/` | Low |
| `src/components/home/ReviewSection.tsx` | Static/placeholder review presentation | Customer reviews | Supabase (`reviews` table or CMS) | Yes (if DB-backed reviews desired) | Storefront `/` | Low |
| `src/components/views/ShopView.tsx` | Client-side filtering/sorting over `getProducts()` + static `collections` import | PLPs, filters, search | Server/API-backed search, dynamic categories & collections | Yes (`categories` table optional/recommended) | `/shop` | Medium |
| `src/components/layout/SiteHeader.tsx` | Hardcoded `links` array (`Shop`, `Fit Rat`, `Our Story`) | Navigation menu | Supabase (`site_settings` / nav config) | Yes (nav JSON/table) | Global header across all pages | Low |
| `src/components/layout/SiteFooter.tsx` | Hardcoded `cols` array + partial `getSite()` (`tagline`, `socials`) | Footer links & brand info | Supabase (`site_settings` / footer config) | Yes (footer JSON/table) | Global footer across all pages | Low |
| `src/components/views/StoryView.tsx` | Hardcoded brand story copy | Editorial page | Supabase CMS / `site_settings` | Yes (optional CMS block) | `/our-story` | Low |
| `src/components/views/SupportView.tsx` | Hardcoded FAQs & static support copy | Support/FAQ page | Supabase CMS / `site_settings` | Yes (optional CMS block) | `/support` | Low |
| `src/lib/admin/data.ts` | Static `productSeeds`, `makeDB()`, `localStorage` persistence (`whell-command-center-v1`) | Admin seed & local DB | Supabase Admin APIs (`/api/admin/*`) | Yes (admin CRUD APIs for products, collections, categories, settings, orders) | Entire Admin Command Center (except Media Library) | High |
| `src/stores/admin-store.ts` | Zustand store backed by `loadDB()` (`localStorage`) | Admin client state | API-synced Zustand / Server Actions | No | Admin Dashboard, Products, Collections, Inventory, Orders, WebsiteBuilder | High |
| `src/components/admin/pages/Products.tsx` | Mutates `useAppStore` (`localStorage`), fallback image `/images/products/fit-rat-01.webp` | Admin Product CRUD | Supabase `/api/admin/products` + R2 `media_assets` | Yes (API routes) | Admin `/products` | High |
| `src/components/admin/pages/Commerce.tsx` | Mutates `useAppStore` (`localStorage`) for Collections, Inventory, Orders, Customers | Admin Commerce CRUD | Supabase `/api/admin/collections`, `orders`, `inventory` | Yes (API routes) | Admin `/collections`, `/inventory`, `/orders`, `/customers` | High |
| `src/components/admin/pages/WebsiteBuilder.tsx` | Edits `db.website` in `localStorage` | Homepage & nav builder | Supabase (`site_settings` / `homepage_sections`) | Yes (API routes + `revalidatePath`) | Admin `/website` | Medium |
| `src/components/admin/pages/ThemeStudio.tsx` | Edits `db.themes` in `localStorage`, references `product.images[0]` | Product theme editor | Supabase (`products.theme`) | Yes (API route) | Admin `/studio/themes` | Medium |
| `src/components/admin/pages/Dashboard.tsx` | Displays `Demo data` banner + reads `db.orders`/`db.products` from `localStorage` | Admin analytics | Supabase read queries / RPCs | Yes (analytics API) | Admin `/` | Medium |
| `src/app/api/orders/route.ts` | Dynamic atomic RPC (`place_order_atomic`) | Checkout & order creation | Already Supabase-backed | No | Checkout flow | Low (Preserve) |
| `src/app/api/admin/media/*` & `src/app/api/media/public/[id]` | Dynamic Supabase `media_assets` + Cloudflare R2 presigned URLs | Media upload, confirm, list, delivery, delete | Already Supabase + R2-backed | No | Admin Media Library & public media delivery | Low (Preserve) |

---

## 3. Existing Supabase Schema Inventory (`0001`–`0014`)

Already present in production (`gaevrblykunymdothkoi`):
- `public.collections` (`id`, `slug`, `name`, `drop_label`, `description`, `image_url`, `status`, `created_at`, `updated_at`)
- `public.products` (`id`, `slug`, `name`, `description`, `collection_id`, `category`, `price`, `price_is_sample`, `currency`, `colors`, `images`, `model_url`, `poster_url`, `layers`, `features`, `materials`, `care`, `on_foot_images`, `release_date`, `theme`, `is_home_demo`, `status`, `created_at`, `updated_at`)
- `public.product_variants` (`id`, `product_id`, `size`, `color`, `sku`, `stock`, `reserved`, `created_at`, `updated_at`)
- `public.site_settings` (`id`, `announcement`, `tagline`, `hero`, `positioning`, `featured_product_ids`, `delivery_note`, `contact_email`, `socials`, `updated_at`)
- `public.media_assets` (`id`, `name`, `object_key`, `url`, `kind`, `mime_type`, `size_bytes`, `category`, `status`, `is_public`, `product_id`, `collection_id`, `uploaded_by`, `created_at`, `updated_at`, etc.)
- `public.orders`, `public.order_items`, `public.user_roles`, `public.audit_logs`

### Schema Gaps Identified for Phase 2
1. **`public.categories`** table (name, slug, description, thumbnail/media_id, parent_id, display_order, is_visible, seo_title, seo_description).
2. **`public.products` extensions** (optional/non-destructive): `short_description`, `brand`, `sale_price`, `sku`, `is_featured`, `is_new_arrival`, `is_bestseller`, `visibility`, `seo_title`, `seo_description`, and `status` check expansion (`archived`).
3. **`public.collections` extensions**: `banner_media_id` / `thumbnail_url`, `display_order`, `is_visible`, `seo_title`, `seo_description`.
4. **`public.homepage_sections`** (or structured `sections` + `navigation` + `footer` columns on `public.site_settings`) for Homepage CMS and Global Store Settings.
5. **`public.media_assets` relationship refinements**: `sort_order`, `role` (`primary`, `gallery`, `thumbnail`, `banner_desktop`, `banner_mobile`, `feature`, `layer`, `model`), or a join table if multi-product sharing is required.

---

## 4. Recommended Next Step (Phase 2)

Proceed to **Phase 2: Supabase Schema & Data-Model Assessment** — inspect the exact live columns/constraints of `public.products`, `public.collections`, `public.site_settings`, and `public.media_assets`, and design the minimal, non-destructive migration (`0015_*`) without modifying production data or breaking existing checkout/RLS.
