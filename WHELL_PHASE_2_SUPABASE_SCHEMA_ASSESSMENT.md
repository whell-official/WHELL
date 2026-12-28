# WHELL — Phase 2: Supabase Schema & Data-Model Assessment

**Project:** `D:\whell-store-updated\whell`  
**Supabase Project:** `gaevrblykunymdothkoi`  
**Execution Mode:** STRICT READ-ONLY  
**Date:** 2026-12-28  
**Reference:** [WHELL_STATIC_TO_DYNAMIC_AUDIT.md](file:///d:/whell-store-updated/whell/docs/WHELL_STATIC_TO_DYNAMIC_AUDIT.md)

---

## 1. Verification Methodology & Live State

- **Migration Sync Check:** Executed `supabase migration list --linked` → confirmed **0001 through 0014** are synchronized between local `supabase/migrations/` and remote project `gaevrblykunymdothkoi`.
- **Read-Only Live REST Inspection (anon publishable key):**
  - `public.products`: **4 published rows** (`fr-01`, `fr-02`, `fr-03`, `fr-04`), categories `Runner`, `Trail`, `Low`, price `7999`, `collection_id = 'fit-rat'`, `is_home_demo = true` on `fr-01`.
  - `public.collections`: **1 published row** (`id = 'fit-rat'`, `slug = 'fit-rat'`, `name = 'FIT RAT'`, `status = 'published'`).
  - `public.site_settings`: **1 row** (`id = 'default'`, `announcement = ["WHELL","FIT RAT","DROP 001"]`, `tagline = "leave a legacy"`, `featured_product_ids = ["fr-01","fr-02","fr-03","fr-04"]`).
  - `public.media_assets`: **0** public active rows visible to `anon`.
- **Schema Definition Source:** Derived from the synchronized migrations `0001`–`0014` (direct `psql` / SQL Editor `information_schema` inspection was not executed in this session because `psql` is not installed locally; read-only verification SQL is included in Appendix A).

---

## 2. Actual Production Schema Inventory

### 2.1 `public.collections` (`0002`)
- **Columns:** `id` (`text` PK), `slug` (`text` NOT NULL UNIQUE), `name` (`text` NOT NULL), `drop_label` (`text` NOT NULL DEFAULT `''`), `description` (`text` NOT NULL DEFAULT `''`), `image_url` (`text` NOT NULL DEFAULT `''`), `status` (`text` NOT NULL DEFAULT `'published'`, `CHECK (status IN ('draft','published','archived'))`), `created_at` (`timestamptz` NOT NULL DEFAULT `now()`), `updated_at` (`timestamptz` NOT NULL DEFAULT `now()`).
- **Triggers:** `trg_collections_updated_at` (`BEFORE UPDATE` → `private.set_updated_at()`).
- **RLS & Grants:** RLS enabled. `SELECT` granted to `anon, authenticated`; `INSERT, UPDATE, DELETE` granted to `authenticated`.
  - `collections_public_read` (`SELECT`, `anon, authenticated`): `status = 'published' OR private.has_staff_or_admin_role()`
  - `collections_admin_write` (`ALL`, `authenticated`): `private.has_admin_role()`

### 2.2 `public.products` (`0002`)
- **Columns:** `id` (`text` PK), `slug` (`text` NOT NULL UNIQUE), `name` (`text` NOT NULL), `description` (`text` NOT NULL DEFAULT `''`), `collection_id` (`text` NOT NULL FK → `public.collections(id)` `ON DELETE RESTRICT`), `category` (`text` NOT NULL DEFAULT `'Runner'`), `price` (`integer` `CHECK (price IS NULL OR price >= 0)`), `price_is_sample` (`boolean` NOT NULL DEFAULT `false`), `currency` (`text` NOT NULL DEFAULT `'INR'`), `colors` (`jsonb` NOT NULL DEFAULT `'[]'`), `images` (`jsonb` NOT NULL DEFAULT `'[]'`), `model_url` (`text`), `poster_url` (`text` NOT NULL DEFAULT `''`), `layers` (`jsonb` NOT NULL DEFAULT `'[]'`), `features` (`jsonb` NOT NULL DEFAULT `'[]'`), `materials` (`text`), `care` (`text`), `on_foot_images` (`jsonb` NOT NULL DEFAULT `'[]'`), `release_date` (`text`), `theme` (`jsonb` NOT NULL DEFAULT `'{}'`), `is_home_demo` (`boolean` NOT NULL DEFAULT `false`), `status` (`text` NOT NULL DEFAULT `'published'`, `CHECK (status IN ('draft','published'))`), `created_at` (`timestamptz` NOT NULL DEFAULT `now()`), `updated_at` (`timestamptz` NOT NULL DEFAULT `now()`).
- **Indexes:** `idx_products_collection_id (collection_id)`, `idx_products_status (status)`.
- **Triggers:** `trg_products_updated_at` (`BEFORE UPDATE` → `private.set_updated_at()`).
- **RLS & Grants:** RLS enabled. `SELECT` to `anon, authenticated`; `INSERT, UPDATE, DELETE` to `authenticated`.
  - `products_public_read` (`SELECT`, `anon, authenticated`): `status = 'published' OR private.has_staff_or_admin_role()`
  - `products_admin_write` (`ALL`, `authenticated`): `private.has_admin_role()`

### 2.3 `public.product_variants` (`0002`)
- **Columns:** `id` (`uuid` PK DEFAULT `gen_random_uuid()`), `product_id` (`text` NOT NULL FK → `public.products(id)` `ON DELETE CASCADE`), `size` (`text` NOT NULL), `color` (`text` NOT NULL DEFAULT `''`), `sku` (`text` NOT NULL DEFAULT `''`), `stock` (`integer` NOT NULL DEFAULT `0`, `CHECK (stock >= 0)`), `reserved` (`integer` NOT NULL DEFAULT `0`, `CHECK (reserved >= 0)`), `created_at`, `updated_at`.
- **Constraints & Indexes:** `UNIQUE (product_id, size)`, `idx_product_variants_product_id (product_id)`.
- **Triggers:** `trg_product_variants_updated_at`.
- **RLS & Grants:** RLS enabled. `SELECT` to `anon, authenticated`; `INSERT, UPDATE, DELETE` to `authenticated`.
  - `variants_public_read` (`SELECT`, `anon, authenticated`): parent product is `published` or `private.has_staff_or_admin_role()`
  - `variants_staff_admin_write` (`ALL`, `authenticated`): `private.has_staff_or_admin_role()`

### 2.4 `public.site_settings` (`0002`)
- **Columns:** `id` (`text` PK DEFAULT `'default'`), `announcement` (`jsonb`), `tagline` (`text`), `hero` (`jsonb`), `positioning` (`text`), `featured_product_ids` (`jsonb`), `delivery_note` (`text`), `contact_email` (`text`), `socials` (`jsonb`), `updated_at` (`timestamptz`).
- **RLS & Grants:** RLS enabled. `site_settings_public_read` (`true` for `anon, authenticated`), `site_settings_admin_write` (`private.has_admin_role()`).

### 2.5 `public.media_assets` (`0002`, `0013`, `0014`)
- **Columns:** `id` (`uuid` PK), `name` (`text`), `object_key` (`text` UNIQUE), `url` (`text`), `kind` (`text` CHECK `('image','glb','video','document')`), `mime` (`text`), `size_bytes` (`bigint` `>= 0`), `uploaded_by` (`uuid` FK → `auth.users(id)`), `created_at`, `product_id` (`text` FK → `products(id)` `ON DELETE SET NULL`), `collection_id` (`text` FK → `collections(id)` `ON DELETE SET NULL`), `category` (`text` CHECK `('gallery','thumbnail','feature','model','layer','collection','branding','admin','temporary')`), `original_filename` (`text`), `status` (`text` CHECK `('pending','active','deleted')`), `sort_order` (`integer`), `layer_mesh_name` (`text`), `is_public` (`boolean` DEFAULT `false`), `updated_at`.
- **Indexes:** `idx_media_assets_product_category (product_id, category, sort_order) WHERE status = 'active'`, `idx_media_assets_status`, `idx_media_assets_uploaded_by_status`, `idx_media_assets_category_status`.
- **RLS & Grants (hardened in `0014`):** `anon` has `SELECT` only on `(status = 'active' AND is_public = true)`; `authenticated` has `SELECT, INSERT, UPDATE, DELETE` (`TRUNCATE/REFERENCES/TRIGGER` revoked in `0014`). Policies: `media_public_active_read`, `media_staff_read`, `media_admin_write`.

### 2.6 `public.orders` & `public.order_items` (`0002`, `0005`, `0008`, `0012`)
- `orders`: `id` (`uuid` PK), `order_number` (`text` UNIQUE), `user_id` (`uuid` FK → `auth.users`), `customer_name`, `customer_email`, `customer_phone`, `shipping_address` (`jsonb`), `subtotal` (`integer >= 0`), `status` (`placed|packed|shipped|delivered|cancelled`), `payment_status` (`demo|pending|paid|failed|refunded`), `is_demo`, `idempotency_key` (unique partial index `idx_orders_idempotency_key`), `created_at`, `updated_at`.
- `order_items`: `id` (`uuid` PK), `order_id` (FK → `orders` `ON DELETE CASCADE`), `product_id` (FK → `products` `ON DELETE RESTRICT`), `product_name`, `size`, `qty` (`1..10`), `unit_price` (`>= 0`), `created_at`.
- **Grants & RLS:** `anon` has NO privileges. Direct `INSERT`/`DELETE`/`UPDATE` revoked from `authenticated`; orders created only via `public.place_order_atomic(...)` → `private.place_order_atomic(...)`, and status updated via `public.update_order_status(...)`.

### 2.7 `public.user_roles` (`0001`) & `public.audit_logs` (`0002`)
- `user_roles`: `id` (`uuid` PK), `user_id` (`uuid` UNIQUE FK → `auth.users` `ON DELETE CASCADE`), `role` (`customer|staff|admin|super_admin`), `is_active` (`boolean`), `created_at`, `updated_at`.
- `audit_logs`: `id` (`uuid` PK), `actor_id`, `actor_email`, `action`, `resource`, `details` (`jsonb`), `created_at`.

---

## 3. Product Schema Gaps (`public.products`)

Existing `public.products` already supports `name`, `slug`, `description`, `collection_id`, `category` (text), `price`, `currency`, `colors`, `images`, `model_url`, `poster_url`, `layers`, `features`, `materials`, `care`, `on_foot_images`, `release_date`, `theme`, `is_home_demo`, and `product_variants` (size, color, sku, stock, reserved).

**Missing fields identified:**
1. `short_description` (`text` DEFAULT `''`)
2. `brand` (`text` NOT NULL DEFAULT `'WHELL'`)
3. `sale_price` (`integer` `CHECK (sale_price IS NULL OR sale_price >= 0)`) — note: keep `price` as authoritative base price unless checkout is explicitly updated
4. `sku` (`text` DEFAULT `''`) — product-level base SKU (variants already have `sku`)
5. `category_id` (`text` nullable FK → `public.categories(id)` `ON DELETE SET NULL`) — keeps `category` text column intact for backward compatibility
6. Merchandising flags: `is_featured` (`boolean` DEFAULT `false`), `is_new_arrival` (`boolean` DEFAULT `false`), `is_bestseller` (`boolean` DEFAULT `false`)
7. `visibility` (`text` DEFAULT `'public'` `CHECK (visibility IN ('public','hidden','unlisted'))`)
8. `status` check constraint currently allows only `('draft','published')` — needs `'archived'` added (`'draft','published','archived'`)
9. `seo_title` (`text` DEFAULT `''`), `seo_description` (`text` DEFAULT `''`)

---

## 4. Collection Schema Gaps (`public.collections`)

Existing `public.collections` supports `id`, `slug`, `name`, `drop_label`, `description`, `image_url`, `status` (`draft|published|archived`), `created_at`, `updated_at`.

**Missing fields identified:**
1. `banner_media_id` (`uuid` FK → `public.media_assets(id)` `ON DELETE SET NULL`)
2. `thumbnail_media_id` (`uuid` FK → `public.media_assets(id)` `ON DELETE SET NULL`)
3. `display_order` (`integer` NOT NULL DEFAULT `0`)
4. `is_visible` (`boolean` NOT NULL DEFAULT `true`)
5. `seo_title` (`text` NOT NULL DEFAULT `''`)
6. `seo_description` (`text` NOT NULL DEFAULT `''`)

---

## 5. Category Architecture Recommendation

`public.categories` does not exist. Live `products.category` values are `'Runner'`, `'Trail'`, and `'Low'`.

**Recommendation:** Create `public.categories` with:
- `id` (`text` PK, e.g. `'runner'`, `'trail'`, `'low'`)
- `name` (`text` NOT NULL)
- `slug` (`text` NOT NULL UNIQUE)
- `description` (`text` NOT NULL DEFAULT `''`)
- `thumbnail_media_id` (`uuid` FK → `public.media_assets(id)` `ON DELETE SET NULL`)
- `parent_id` (`text` FK → `public.categories(id)` `ON DELETE SET NULL`)
- `display_order` (`integer` NOT NULL DEFAULT `0`)
- `is_visible` (`boolean` NOT NULL DEFAULT `true`)
- `seo_title` (`text` NOT NULL DEFAULT `''`)
- `seo_description` (`text` NOT NULL DEFAULT `''`)
- `created_at`, `updated_at` (`private.set_updated_at()` trigger)
- **Migration safety:** Keep `products.category` (`text`) intact and add nullable `products.category_id` FK so existing queries and checkout never break during transition.

---

## 6. Homepage CMS Assessment (`site_settings` JSONB vs. `homepage_sections` Table)

| Dimension | Option A: Extend `site_settings` JSONB | Option B: Dedicated `public.homepage_sections` Table |
|---|---|---|
| Data integrity | Weak schema validation on nested arrays | Strong SQL columns, check constraints, FKs to `media_assets` |
| Query complexity | Single row fetch | Single ordered `SELECT ... WHERE is_visible = true ORDER BY display_order` |
| Admin editing | Requires rewriting entire JSON blob on every edit | Independent row-level CRUD, reordering, toggling visibility |
| Ordering & scheduling | Manual array rewrites | `display_order` integer + optional `starts_at`/`ends_at` |
| Future extensibility | Hard to index or join media relationships | Easy FK joins to `media_assets` (desktop/mobile) and collections |

**Recommendation:** **Hybrid approach (Option B + Global Settings on `site_settings`)**:
- Keep `public.site_settings` for **global store configuration** (add `store_name`, `navigation` JSONB, `footer` JSONB, `currency`, `logo_media_id`, `favicon_media_id`).
- Create `public.homepage_sections` for **structured homepage sections** (`id`, `section_key`, `section_type`, `title`, `subtitle`, `body`, `cta_label`, `cta_href`, `desktop_media_id`, `mobile_media_id`, `config` JSONB for product/collection source rules, `display_order`, `is_visible`, `created_at`, `updated_at`).

---

## 7. R2 Media Relationship Assessment (`public.media_assets`)

`public.media_assets` (after `0013`) already supports:
- `product_id`, `collection_id`, `category` (`gallery|thumbnail|feature|model|layer|collection|branding|admin|temporary`), `sort_order`, `layer_mesh_name`, `status` (`pending|active|deleted`), `is_public`.

**Assessment:**
- Existing columns are **nearly sufficient** for 1-to-1 product/collection ownership without adding a premature join table.
- Minor additive refinements recommended:
  - `media_role` (`text` DEFAULT `'gallery'` `CHECK (media_role IN ('primary','gallery','thumbnail','banner_desktop','banner_mobile','feature','layer','model','brand'))`) so desktop/mobile banners and primary images are unambiguous.
  - `alt_text` (`text` NOT NULL DEFAULT `''`) for storefront accessibility & SEO.
  - `variant_id` (`uuid` nullable FK → `public.product_variants(id)` `ON DELETE SET NULL`) for optional variant-specific imagery.
- Secure R2 delivery (`/api/media/public/[id]` and `/api/admin/media/[id]/url`) remains completely preserved.

---

## 8. Admin CRUD & Checkout Compatibility

- **Admin CRUD:** `products`, `product_variants`, `collections`, `categories`, `site_settings`, `homepage_sections`, and `media_assets` all support `private.has_admin_role()` write policies (`orders` read/status update via `public.update_order_status`). Missing pieces are Next.js API routes (`/api/admin/products`, `/api/admin/collections`, `/api/admin/categories`, `/api/admin/settings`, `/api/admin/homepage`) to replace `localStorage` (`src/lib/admin/data.ts`).
- **Checkout Compatibility (`private.place_order_atomic`):**
  - `place_order_atomic` queries `public.products` (`where id = ... and status = 'published'`) and `public.product_variants` (`where product_id = ... and size = ... for update`), using `v_product.price` and `v_variant.stock`.
  - **Impact of proposed migration 0015:** Zero breaking changes. `products.id`, `products.status`, `products.price`, and `product_variants (product_id, size, stock)` are untouched. Adding `'archived'` to `products.status` ensures archived products are automatically rejected by `status = 'published'`.
- **RBAC / RLS Note (`0014`):** Keep `private.has_staff_or_admin_role()` EXECUTE grants intact because `collections_public_read`, `products_public_read`, and `variants_public_read` evaluate it for `anon, authenticated`.

---

## 9. Proposed Migration `0015_dynamic_storefront_foundation.sql` (Draft — Not Executed)

> **Status:** Proposed only. Do not apply without explicit owner review and approval.

```sql
-- Migration 0015: Dynamic Storefront Foundation (Non-Destructive / Additive)
-- Project: gaevrblykunymdothkoi
-- DO NOT APPLY WITHOUT EXPLICIT APPROVAL.

BEGIN;

-- 1. Categories table
CREATE TABLE IF NOT EXISTS public.categories (
  id text PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  thumbnail_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  parent_id text REFERENCES public.categories(id) ON DELETE SET NULL,
  display_order integer NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  seo_title text NOT NULL DEFAULT '',
  seo_description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_categories_visible_order
  ON public.categories (is_visible, display_order);

DROP TRIGGER IF EXISTS trg_categories_updated_at ON public.categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON public.categories
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.categories TO authenticated;

DROP POLICY IF EXISTS "categories_public_read" ON public.categories;
CREATE POLICY "categories_public_read"
  ON public.categories FOR SELECT
  TO anon, authenticated
  USING (is_visible = true OR private.has_staff_or_admin_role());

DROP POLICY IF EXISTS "categories_admin_write" ON public.categories;
CREATE POLICY "categories_admin_write"
  ON public.categories FOR ALL
  TO authenticated
  USING (private.has_admin_role())
  WITH CHECK (private.has_admin_role());

-- 2. Extend public.products (additive only; checkout columns preserved)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS short_description text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS brand text NOT NULL DEFAULT 'WHELL',
  ADD COLUMN IF NOT EXISTS sale_price integer CHECK (sale_price IS NULL OR sale_price >= 0),
  ADD COLUMN IF NOT EXISTS sku text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS category_id text REFERENCES public.categories(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS is_featured boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_new_arrival boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS is_bestseller boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'public'
    CHECK (visibility IN ('public', 'hidden', 'unlisted')),
  ADD COLUMN IF NOT EXISTS seo_title text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seo_description text NOT NULL DEFAULT '';

-- Allow 'archived' status alongside 'draft' and 'published'
ALTER TABLE public.products DROP CONSTRAINT IF EXISTS products_status_check;
ALTER TABLE public.products ADD CONSTRAINT products_status_check
  CHECK (status IN ('draft', 'published', 'archived'));

CREATE INDEX IF NOT EXISTS idx_products_category_id ON public.products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_featured ON public.products (is_featured) WHERE status = 'published';

-- 3. Extend public.collections
ALTER TABLE public.collections
  ADD COLUMN IF NOT EXISTS banner_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS thumbnail_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_visible boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS seo_title text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seo_description text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_collections_visible_order
  ON public.collections (is_visible, display_order);

-- 4. Extend public.site_settings for global store settings & navigation
ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS store_name text NOT NULL DEFAULT 'WHELL',
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS logo_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS favicon_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS navigation jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS footer jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 5. Homepage CMS sections table
CREATE TABLE IF NOT EXISTS public.homepage_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_key text NOT NULL UNIQUE,
  section_type text NOT NULL
    CHECK (section_type IN ('hero', 'collection_feature', 'product_row', 'promo_banner', 'feature_grid', 'reviews', 'custom')),
  title text NOT NULL DEFAULT '',
  subtitle text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  cta_label text NOT NULL DEFAULT '',
  cta_href text NOT NULL DEFAULT '',
  desktop_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  mobile_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  display_order integer NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_homepage_sections_visible_order
  ON public.homepage_sections (is_visible, display_order);

DROP TRIGGER IF EXISTS trg_homepage_sections_updated_at ON public.homepage_sections;
CREATE TRIGGER trg_homepage_sections_updated_at
  BEFORE UPDATE ON public.homepage_sections
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

ALTER TABLE public.homepage_sections ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.homepage_sections TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.homepage_sections TO authenticated;

DROP POLICY IF EXISTS "homepage_sections_public_read" ON public.homepage_sections;
CREATE POLICY "homepage_sections_public_read"
  ON public.homepage_sections FOR SELECT
  TO anon, authenticated
  USING (is_visible = true OR private.has_staff_or_admin_role());

DROP POLICY IF EXISTS "homepage_sections_admin_write" ON public.homepage_sections;
CREATE POLICY "homepage_sections_admin_write"
  ON public.homepage_sections FOR ALL
  TO authenticated
  USING (private.has_admin_role())
  WITH CHECK (private.has_admin_role());

-- 6. Media relationship refinements on public.media_assets
ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS media_role text NOT NULL DEFAULT 'gallery'
    CHECK (media_role IN ('primary', 'gallery', 'thumbnail', 'banner_desktop', 'banner_mobile', 'feature', 'layer', 'model', 'brand')),
  ADD COLUMN IF NOT EXISTS alt_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_media_assets_collection_role
  ON public.media_assets (collection_id, media_role, sort_order)
  WHERE status = 'active';

COMMIT;
```

---

## 10. Rollback Strategy

Each change in `0015` is additive:
1. Drop new tables (`DROP TABLE IF EXISTS public.homepage_sections; DROP TABLE IF EXISTS public.categories;` after dropping `products.category_id`).
2. Drop added columns (`ALTER TABLE ... DROP COLUMN IF EXISTS ...`) on `products`, `collections`, `site_settings`, `media_assets`.
3. Restore `products_status_check` to `CHECK (status IN ('draft', 'published'))` (after ensuring no rows have `'archived'`).

---

## 11. Implementation Sequence & Unresolved Risks

### Sequence
1. **Phase 2 (Done):** Schema assessment & migration 0015 draft.
2. **Phase 3:** R2 media relationship & backfill design (`WHELL_R2_MEDIA_MIGRATION_PLAN.md`).
3. **Phase 4:** Data backfill plan & migration 0015 approval/execution.
4. **Phase 5:** Centralized data services (`src/lib/catalog/*`, `product-service`, `collection-service`, `category-service`, `homepage-service`, `store-settings-service`).
5. **Phase 6:** Dynamic storefront migration (including `/collections/[slug]`, dynamic metadata/sitemap).
6. **Phase 7:** Admin CMS APIs & UI wiring (replacing `localStorage` in `admin-store.ts`).
7. **Phase 8:** Remove static business data (`src/data/*`, `public/images/*`) after R2 backfill verification.

### Unresolved Risks
- Live `pg_constraint` / `pg_indexes` exact constraint names (such as `products_status_check`) should be confirmed once in Supabase SQL Editor before running `0015`.
- Existing product `images` / `poster_url` still reference `/images/products/*.webp`; they must be preserved until Phase H R2 backfill is verified.

---

## 12. Final Verdict

**READY FOR PHASE 3**

All required tables, RLS policies, checkout RPCs, and schema extensions are clearly understood and non-destructive. No production SQL was executed and no source files were modified.

---

### Appendix A — Read-Only SQL Verification Query (Optional Pre-Apply Check in Supabase SQL Editor)

```sql
SELECT conname, contype, pg_get_constraintdef(oid)
FROM pg_constraint
WHERE conrelid IN ('public.products'::regclass, 'public.collections'::regclass, 'public.site_settings'::regclass, 'public.media_assets'::regclass)
ORDER BY conrelid::text, conname;
```
