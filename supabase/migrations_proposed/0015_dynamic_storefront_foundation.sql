-- Migration 0015: Dynamic Storefront & Admin CMS Foundation (PROPOSED — DO NOT APPLY WITHOUT APPROVAL)
-- Target Supabase Project: gaevrblykunymdothkoi
-- Non-destructive / additive only. Preserves checkout RPC, RBAC, and existing data.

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

-- 6. Media relationship refinements on public.media_assets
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
