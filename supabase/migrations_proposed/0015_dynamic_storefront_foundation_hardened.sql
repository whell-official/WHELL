-- Migration 0015 (HARDENED): Dynamic Storefront & Admin CMS Foundation
-- Target Supabase Project: gaevrblykunymdothkoi
-- Status: PROPOSED — DO NOT APPLY WITHOUT EXPLICIT APPROVAL AND LIVE PREFLIGHT.
--
-- Hardening applied over initial 0015 draft:
--   1. Replaced broad regex constraint dropping with exact single-column CHECK verification + data pre-validation.
--   2. Prevented self-parent cycles on public.categories (parent_id <> id).
--   3. Updated products & collections SELECT RLS policies to enforce visibility/is_visible and split anon vs authenticated.
--   4. Added safe URL CHECK on homepage_sections.cta_href to block javascript:/data: schemes.
--   5. Preserved checkout RPCs, product IDs, prices, variants, and RBAC untouched.

BEGIN;

-- =============================================================================
-- 1. Categories Table
-- =============================================================================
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
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT categories_no_self_parent CHECK (parent_id IS NULL OR parent_id <> id)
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

-- =============================================================================
-- 2. Extend public.products (additive only; checkout price/id/variants intact)
-- =============================================================================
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

-- Validate existing product status values and replace ONLY the exact status CHECK constraint
DO $$
DECLARE
  v_invalid_count integer;
  v_match_count integer;
  v_conname text;
BEGIN
  SELECT count(*) INTO v_invalid_count
  FROM public.products
  WHERE status NOT IN ('draft', 'published', 'archived');

  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: % row(s) in public.products have unexpected status values.', v_invalid_count;
  END IF;

  SELECT count(*), min(conname)
  INTO v_match_count, v_conname
  FROM pg_constraint
  WHERE conrelid = 'public.products'::regclass
    AND contype = 'c'
    AND (
      conname = 'products_status_check'
      OR pg_get_constraintdef(oid) ~* '^\s*CHECK\s*\(\s*\(?status\s*=\s*ANY\s*\('
      OR pg_get_constraintdef(oid) ~* '^\s*CHECK\s*\(\s*\(?status\s+IN\s*\('
    );

  IF v_match_count = 0 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: expected status CHECK constraint on public.products was not found.';
  ELSIF v_match_count > 1 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: ambiguous status CHECK constraints (% matches) on public.products.', v_match_count;
  END IF;

  EXECUTE format('ALTER TABLE public.products DROP CONSTRAINT %I', v_conname);
END $$;

ALTER TABLE public.products
  ADD CONSTRAINT products_status_check
  CHECK (status IN ('draft', 'published', 'archived'));

CREATE INDEX IF NOT EXISTS idx_products_category_id ON public.products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_featured ON public.products (is_featured) WHERE status = 'published';

-- Enforce visibility alongside status in RLS (split anon vs authenticated)
DROP POLICY IF EXISTS "products_public_read" ON public.products;
DROP POLICY IF EXISTS "products_anon_read" ON public.products;
CREATE POLICY "products_anon_read"
  ON public.products FOR SELECT
  TO anon
  USING (status = 'published' AND visibility IN ('public', 'unlisted'));

DROP POLICY IF EXISTS "products_auth_read" ON public.products;
CREATE POLICY "products_auth_read"
  ON public.products FOR SELECT
  TO authenticated
  USING (
    (status = 'published' AND visibility IN ('public', 'unlisted'))
    OR private.has_staff_or_admin_role()
  );

DROP POLICY IF EXISTS "variants_public_read" ON public.product_variants;
DROP POLICY IF EXISTS "variants_anon_read" ON public.product_variants;
CREATE POLICY "variants_anon_read"
  ON public.product_variants FOR SELECT
  TO anon
  USING (
    EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_id
        AND p.status = 'published'
        AND p.visibility IN ('public', 'unlisted')
    )
  );

DROP POLICY IF EXISTS "variants_auth_read" ON public.product_variants;
CREATE POLICY "variants_auth_read"
  ON public.product_variants FOR SELECT
  TO authenticated
  USING (
    private.has_staff_or_admin_role()
    OR EXISTS (
      SELECT 1 FROM public.products p
      WHERE p.id = product_id
        AND p.status = 'published'
        AND p.visibility IN ('public', 'unlisted')
    )
  );

-- =============================================================================
-- 3. Extend public.collections
-- =============================================================================
ALTER TABLE public.collections
  ADD COLUMN IF NOT EXISTS banner_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS thumbnail_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS display_order integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS is_visible boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS seo_title text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS seo_description text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS idx_collections_visible_order
  ON public.collections (is_visible, display_order);

DROP POLICY IF EXISTS "collections_public_read" ON public.collections;
DROP POLICY IF EXISTS "collections_anon_read" ON public.collections;
CREATE POLICY "collections_anon_read"
  ON public.collections FOR SELECT
  TO anon
  USING (status = 'published' AND is_visible = true);

DROP POLICY IF EXISTS "collections_auth_read" ON public.collections;
CREATE POLICY "collections_auth_read"
  ON public.collections FOR SELECT
  TO authenticated
  USING ((status = 'published' AND is_visible = true) OR private.has_staff_or_admin_role());

-- =============================================================================
-- 4. Extend public.site_settings
-- =============================================================================
ALTER TABLE public.site_settings
  ADD COLUMN IF NOT EXISTS store_name text NOT NULL DEFAULT 'WHELL',
  ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS logo_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS favicon_media_id uuid REFERENCES public.media_assets(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS navigation jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS footer jsonb NOT NULL DEFAULT '{}'::jsonb;

-- =============================================================================
-- 5. Homepage CMS Sections Table
-- =============================================================================
CREATE TABLE IF NOT EXISTS public.homepage_sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  section_key text NOT NULL UNIQUE,
  section_type text NOT NULL
    CHECK (section_type IN ('hero', 'collection_feature', 'product_row', 'promo_banner', 'feature_grid', 'reviews', 'custom')),
  title text NOT NULL DEFAULT '',
  subtitle text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  cta_label text NOT NULL DEFAULT '',
  cta_href text NOT NULL DEFAULT ''
    CHECK (cta_href = '' OR cta_href ~ '^(/|https://)'),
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

-- =============================================================================
-- 6. Media Relationship Refinements on public.media_assets
-- =============================================================================
ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS media_role text NOT NULL DEFAULT 'gallery'
    CHECK (media_role IN ('primary', 'gallery', 'thumbnail', 'banner_desktop', 'banner_mobile', 'feature', 'layer', 'model', 'brand')),
  ADD COLUMN IF NOT EXISTS alt_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL;

-- Validate existing category values and replace ONLY the exact category CHECK constraint
DO $$
DECLARE
  v_invalid_count integer;
  v_match_count integer;
  v_conname text;
BEGIN
  SELECT count(*) INTO v_invalid_count
  FROM public.media_assets
  WHERE category NOT IN ('gallery', 'thumbnail', 'feature', 'model', 'layer', 'collection', 'branding', 'homepage', 'admin', 'temporary');

  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: % row(s) in public.media_assets have unexpected category values.', v_invalid_count;
  END IF;

  SELECT count(*), min(conname)
  INTO v_match_count, v_conname
  FROM pg_constraint
  WHERE conrelid = 'public.media_assets'::regclass
    AND contype = 'c'
    AND (
      conname = 'media_assets_category_check'
      OR pg_get_constraintdef(oid) ~* '^\s*CHECK\s*\(\s*\(?category\s*=\s*ANY\s*\('
      OR pg_get_constraintdef(oid) ~* '^\s*CHECK\s*\(\s*\(?category\s+IN\s*\('
    );

  IF v_match_count = 0 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: expected category CHECK constraint on public.media_assets was not found.';
  ELSIF v_match_count > 1 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: ambiguous category CHECK constraints (% matches) on public.media_assets.', v_match_count;
  END IF;

  EXECUTE format('ALTER TABLE public.media_assets DROP CONSTRAINT %I', v_conname);
END $$;

ALTER TABLE public.media_assets
  ADD CONSTRAINT media_assets_category_check
  CHECK (category IN ('gallery', 'thumbnail', 'feature', 'model', 'layer', 'collection', 'branding', 'homepage', 'admin', 'temporary'));

CREATE INDEX IF NOT EXISTS idx_media_assets_collection_role
  ON public.media_assets (collection_id, media_role, sort_order)
  WHERE status = 'active';

COMMIT;
