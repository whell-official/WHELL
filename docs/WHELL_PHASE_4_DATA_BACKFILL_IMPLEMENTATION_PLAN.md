# WHELL — Phase 4: Data Backfill & Migration Implementation Plan

**Project:** `D:\whell-store-updated\whell`  
**Supabase Project:** `gaevrblykunymdothkoi`  
**Cloudflare R2 Bucket:** `whell-products`  
**Execution Mode:** STRICT PLANNING & VERIFICATION ONLY (No SQL, R2, or source mutations executed)  
**Date:** 2026-12-28  
**References:** [WHELL_STATIC_TO_DYNAMIC_AUDIT.md](file:///d:/whell-store-updated/whell/docs/WHELL_STATIC_TO_DYNAMIC_AUDIT.md), [WHELL_PHASE_2_SUPABASE_SCHEMA_ASSESSMENT.md](file:///d:/whell-store-updated/whell/WHELL_PHASE_2_SUPABASE_SCHEMA_ASSESSMENT.md), [WHELL_PHASE_3_R2_MEDIA_MIGRATION_PLAN.md](file:///d:/whell-store-updated/whell/docs/WHELL_PHASE_3_R2_MEDIA_MIGRATION_PLAN.md)

---

## 1. Phase 4A — Migration 0015 Security & Correctness Review

Reviewing the Phase 2 draft of `0015_dynamic_storefront_foundation.sql` against synchronized migrations `0001`–`0014` surfaced **four important refinements**:

1. **Dynamic `CHECK` constraint replacement (`products.status` and `media_assets.category`):**
   - In `0002`, `products.status` used an unnamed inline `CHECK (status IN ('draft', 'published'))`. Relying solely on `DROP CONSTRAINT IF EXISTS products_status_check` can silently fail if PostgreSQL assigned a different auto-generated constraint name.
   - **Fix:** Use a `DO $$` block querying `pg_constraint` (`contype = 'c'` referencing `status` on `public.products`) to drop any existing status check constraint before adding `products_status_check`. Apply the same pattern for `media_assets.category` if adding `'homepage'`.
2. **Split `anon` vs. `authenticated` SELECT policies on new tables (`categories`, `homepage_sections`):**
   - Per `0014`, `private.has_staff_or_admin_role()` should not be evaluated by `anon` on new tables.
   - **Fix:** Split `categories_public_read` and `homepage_sections_public_read` into separate `TO anon USING (is_visible = true)` and `TO authenticated USING (is_visible = true OR private.has_staff_or_admin_role())` policies.
3. **Explicit least-privilege grants on new tables:**
   - Grant only `SELECT` to `anon, authenticated` and `INSERT, UPDATE, DELETE` to `authenticated` (never `ALL` or `TRUNCATE/REFERENCES/TRIGGER`, consistent with `0014`), plus `REVOKE ALL ON TABLE ... FROM PUBLIC`.
4. **FK & Dependency Order Verification:**
   - `public.categories` is created **before** `public.products.category_id` FK is added.
   - `categories.thumbnail_media_id`, `collections.banner_media_id`, `collections.thumbnail_media_id`, `homepage_sections.desktop_media_id`, `homepage_sections.mobile_media_id`, `site_settings.logo_media_id`, `site_settings.favicon_media_id` all use `uuid` → `public.media_assets(id) ON DELETE SET NULL`.
   - `media_assets.variant_id` uses `uuid` → `public.product_variants(id) ON DELETE SET NULL`.
   - `private.has_admin_role()` is used only in `TO authenticated` write policies (safe after `0014`).
   - `private.set_updated_at()` exists (`0001`) and matches trigger signatures on `categories` and `homepage_sections`.

---

## 2. Corrected Migration 0015 SQL Draft (Not Executed)

```sql
-- Migration 0015: Dynamic Storefront Foundation (Corrected & Hardened)
-- Target: gaevrblykunymdothkoi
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
REVOKE ALL ON TABLE public.categories FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.categories TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.categories TO authenticated;

DROP POLICY IF EXISTS "categories_anon_read" ON public.categories;
CREATE POLICY "categories_anon_read"
  ON public.categories FOR SELECT
  TO anon
  USING (is_visible = true);

DROP POLICY IF EXISTS "categories_auth_read" ON public.categories;
CREATE POLICY "categories_auth_read"
  ON public.categories FOR SELECT
  TO authenticated
  USING (is_visible = true OR private.has_staff_or_admin_role());

DROP POLICY IF EXISTS "categories_admin_write" ON public.categories;
CREATE POLICY "categories_admin_write"
  ON public.categories FOR ALL
  TO authenticated
  USING (private.has_admin_role())
  WITH CHECK (private.has_admin_role());

-- 2. Extend public.products (additive only; checkout price/status/id preserved)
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

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.products'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* '\mstatus\M'
  LOOP
    EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.products
  ADD CONSTRAINT products_status_check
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

-- 4. Extend public.site_settings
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
REVOKE ALL ON TABLE public.homepage_sections FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.homepage_sections TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.homepage_sections TO authenticated;

DROP POLICY IF EXISTS "homepage_sections_anon_read" ON public.homepage_sections;
CREATE POLICY "homepage_sections_anon_read"
  ON public.homepage_sections FOR SELECT
  TO anon
  USING (is_visible = true);

DROP POLICY IF EXISTS "homepage_sections_auth_read" ON public.homepage_sections;
CREATE POLICY "homepage_sections_auth_read"
  ON public.homepage_sections FOR SELECT
  TO authenticated
  USING (is_visible = true OR private.has_staff_or_admin_role());

DROP POLICY IF EXISTS "homepage_sections_admin_write" ON public.homepage_sections;
CREATE POLICY "homepage_sections_admin_write"
  ON public.homepage_sections FOR ALL
  TO authenticated
  USING (private.has_admin_role())
  WITH CHECK (private.has_admin_role());

-- 6. Media relationship refinements on public.media_assets (including 'homepage' category)
ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS media_role text NOT NULL DEFAULT 'gallery'
    CHECK (media_role IN ('primary', 'gallery', 'thumbnail', 'banner_desktop', 'banner_mobile', 'feature', 'layer', 'model', 'brand')),
  ADD COLUMN IF NOT EXISTS alt_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL;

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.media_assets'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ~* '\mcategory\M'
  LOOP
    EXECUTE format('ALTER TABLE public.media_assets DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.media_assets
  ADD CONSTRAINT media_assets_category_check
  CHECK (category IN ('gallery', 'thumbnail', 'feature', 'model', 'layer', 'collection', 'branding', 'homepage', 'admin', 'temporary'));

CREATE INDEX IF NOT EXISTS idx_media_assets_collection_role
  ON public.media_assets (collection_id, media_role, sort_order)
  WHERE status = 'active';

COMMIT;
```

---

## 3. Phase 4B — Exact Data Backfill Mapping

### 3.1 Categories Seed Mapping (Idempotent `ON CONFLICT (id) DO NOTHING`)
| `id` | `name` | `slug` | `display_order` | `is_visible` | Linked `products.category` |
|---|---|---|---|---|---|
| `runner` | `Runner` | `runner` | `1` | `true` | `fr-01`, `fr-03` |
| `trail` | `Trail` | `trail` | `2` | `true` | `fr-02` |
| `low` | `Low` | `low` | `3` | `true` | `fr-04` |

`UPDATE public.products p SET category_id = lower(p.category) WHERE p.category_id IS NULL AND EXISTS (SELECT 1 FROM public.categories c WHERE c.id = lower(p.category));`

### 3.2 Collection & Products Preservation Mapping (`0004_seed_fit_rat.sql` live rows)
- **Collection:** `id = 'fit-rat'`, `slug = 'fit-rat'`, `name = 'FIT RAT'`, `status = 'published'`, `is_visible = true`, `display_order = 1`.
- **Products (preserve IDs, slugs, prices `7999`, variants `UK 6`–`UK 11`, order FK integrity):**
  - `fr-01` (`fit-rat-01`, `FIT RAT 01`, `Runner`, `category_id = 'runner'`, `is_home_demo = true`, `is_featured = true`, `is_new_arrival = true`)
  - `fr-02` (`fit-rat-02`, `FIT RAT 02`, `Trail`, `category_id = 'trail'`, `is_featured = true`, `is_new_arrival = true`)
  - `fr-03` (`fit-rat-03`, `FIT RAT 03`, `Runner`, `category_id = 'runner'`, `is_featured = true`, `is_new_arrival = true`)
  - `fr-04` (`fit-rat-04`, `FIT RAT 04`, `Low`, `category_id = 'low'`, `is_featured = true`, `is_new_arrival = true`)

---

## 4. Phase 4C — Idempotent R2 Upload & Backfill Procedure

A dedicated idempotent script (`scripts/backfill-media-to-r2.mjs`, to be authored only when approved) will execute per asset:

1. **Idempotency Check First:** Query `public.media_assets` for an existing `status = 'active'` row matching `(product_id, media_role, original_filename)` or `(collection_id, media_role, original_filename)`. If found, verify `HeadObjectCommand` in R2 and skip upload.
2. **Read Local File:** Read exact bytes from `public/images/...`, compute size and verify `image/webp` magic header (`RIFF....WEBP`).
3. **Generate Safe Key:** Use `buildR2ObjectKey(...)` from `src/lib/storage/object-keys.ts` (never overwrite existing unrelated keys; deterministic or UUID-suffixed).
4. **Upload & Verify:**
   - `PutObjectCommand` to `whell-products` with `ContentType: 'image/webp'`.
   - `HeadObjectCommand` to confirm `ContentLength === localBytes.length` and `ContentType === 'image/webp'`.
5. **Activate `media_assets` Row:** Insert row with `status = 'active'`, `is_public = true`, `media_role = 'primary'` (or `'banner_desktop'`), `sort_order = 0`, `url = ''` (never persist raw `r2.dev` URLs in API responses; keep `url` internal/empty).
6. **Link Entity:** Update `products.poster_url = '/api/media/public/' + id` and `products.images = ['/api/media/public/' + id]` (or `collections.image_url` + `collections.banner_media_id = id`).
7. **Logging Hygiene:** Log only `{ assetKey, mediaId, status, bytes }` — never log credentials, access keys, or presigned URLs.

---

## 5. Phase 4D & 4E — Storefront Compatibility, Homepage & Brand Media

- **Storefront Compatibility:** Keep `public/images/*` untouched until Phase 8. If any `/api/media/public/{id}` check fails, rollback that specific product/collection row back to `/images/...` independently.
- **Homepage & Brand Media (`object-keys.ts` update required in Phase 5):**
  - Extend `MediaScope` in `src/lib/storage/object-keys.ts` to include `"homepage"`, update `scopeToCategory`, and update `SAFE_R2_KEY` regex to allow `homepage` alongside `branding` and `collections`.
  - Logo and favicon use `branding` scope and link via `site_settings.logo_media_id` / `favicon_media_id`.
  - Desktop/mobile hero and promotional banners use `homepage` scope and link via `homepage_sections.desktop_media_id` / `mobile_media_id`.

---

## 6. Verification Commands, SQL & Acceptance Criteria (Phase 4F)

### Post-Migration & Backfill Verification SQL (Read-Only)
```sql
-- 1. Verify all 5 backfilled media_assets rows
SELECT id, product_id, collection_id, category, media_role, status, is_public, size_bytes
FROM public.media_assets
WHERE status = 'active' AND is_public = true
ORDER BY product_id NULLS LAST, collection_id;

-- 2. Verify product category_id & media URL cutover
SELECT id, slug, category, category_id, price, status, poster_url
FROM public.products
ORDER BY id;

-- 3. Verify private/admin/temporary remain non-public
SELECT COUNT(*) AS leaked_private_count
FROM public.media_assets
WHERE category IN ('admin', 'temporary') AND is_public = true;
```

### Acceptance Criteria Checklist
- [ ] All 5 local assets exist in R2 (`HeadObject` `200`, matching `ContentLength` & `image/webp`).
- [ ] All 5 have `status = 'active'`, `is_public = true` in `public.media_assets` with valid `product_id`/`collection_id`.
- [ ] `GET /api/media/public/{id}` returns `302` for all 5; returns `404` for `admin`, `temporary`, `pending`, `deleted`.
- [ ] `GET /api/admin/media/{id}/url` requires authenticated `staff`/`admin`/`super_admin`.
- [ ] `public.products` prices (`7999`), variants (`UK 6`–`UK 11`), and `orders`/`order_items` remain intact; checkout `place_order_atomic` succeeds.
- [ ] `public/images/*` fallbacks remain on disk until Phase 8 approval.

---

## 7. Rollback Plan

1. **Per-Asset URL Rollback:** `UPDATE public.products SET poster_url = '/images/products/fit-rat-01.webp', images = '["/images/products/fit-rat-01.webp"]'::jsonb WHERE id = 'fr-01';` (and set `media_assets.is_public = false`).
2. **Migration 0015 Rollback:** Drop `homepage_sections`, drop `products.category_id`, drop `categories`, drop added columns on `products`, `collections`, `site_settings`, `media_assets`, and restore `products_status_check` / `media_assets_category_check` (once no `'archived'`/`'homepage'` rows exist).

---

## 8. Final Verdict

**READY FOR PHASE 5**

Migration `0015` has been hardened for live constraint names, split `anon`/`authenticated` RLS, least-privilege grants, and checkout compatibility. All 5 assets, categories, and idempotent R2 backfill steps are mapped and ready for Phase 5 (Centralized Data Services) or approved `0015` execution.
