-- Migration 0015 (FINAL HARDENED): Dynamic Storefront & Admin CMS Foundation
-- Target Supabase Project: gaevrblykunymdothkoi
-- Status: PROPOSED — DO NOT APPLY WITHOUT EXPLICIT APPROVAL AND LIVE PREFLIGHT.
--
-- Hardening applied in this final revision:
--   1. Strict AND-based constraint matching (exact conname AND exact normalized definition; fails if count <> 1).
--   2. Explicit NULL + value validation before replacing CHECK constraints.
--   3. Multi-node category cycle prevention via private.prevent_category_cycle() trigger + self-parent CHECK.
--   4. Hardened homepage_sections.cta_href CHECK rejecting protocol-relative (//), javascript:, data:, vbscript:, whitespace.
--   5. Post-ADD COLUMN verification of data_type and is_nullable against information_schema.columns.
--   6. Split anon/authenticated RLS policies enforcing visibility without touching admin/staff/media/checkout policies.

BEGIN;

-- =============================================================================
-- 1. Categories Table + Multi-Node Cycle Prevention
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

-- Statement-level lock trigger: acquires hierarchy advisory lock BEFORE
-- PostgreSQL takes any row locks on multi-row INSERT/UPDATE OF parent_id,
-- preventing row-lock deadlocks on opposite row-update ordering while leaving
-- non-parent_id updates completely unlocked.
CREATE OR REPLACE FUNCTION private.lock_category_hierarchy()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog
AS $$
BEGIN
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('public.categories:hierarchy', 0)
  );
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_categories_lock_hierarchy ON public.categories;
CREATE TRIGGER trg_categories_lock_hierarchy
  BEFORE INSERT OR UPDATE OF parent_id ON public.categories
  FOR EACH STATEMENT EXECUTE FUNCTION private.lock_category_hierarchy();

CREATE OR REPLACE FUNCTION private.prevent_category_cycle()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_has_cycle boolean := false;
BEGIN
  -- Root categories cannot form cycles.
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Direct self-parent check (also enforced by CHECK constraint).
  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'Category % cannot be its own parent.', NEW.id;
  END IF;

  -- Defense-in-depth: ensure advisory lock is held even if invoked directly.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('public.categories:hierarchy', 0)
  );

  -- Maximum permitted hierarchy depth: 15 ancestor hops (16 total levels).
  WITH RECURSIVE ancestors AS (
    SELECT c.id, c.parent_id, 1 AS depth
    FROM public.categories c
    WHERE c.id = NEW.parent_id
    UNION ALL
    SELECT p.id, p.parent_id, a.depth + 1
    FROM public.categories p
    JOIN ancestors a ON p.id = a.parent_id
    WHERE a.depth < 16
  )
  SELECT EXISTS (
    SELECT 1 FROM ancestors WHERE id = NEW.id OR depth >= 16
  ) INTO v_has_cycle;

  IF v_has_cycle THEN
    RAISE EXCEPTION 'Category hierarchy cycle or max depth (16 levels) exceeded for category %.', NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_categories_prevent_cycle ON public.categories;
CREATE TRIGGER trg_categories_prevent_cycle
  BEFORE INSERT OR UPDATE OF parent_id ON public.categories
  FOR EACH ROW EXECUTE FUNCTION private.prevent_category_cycle();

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

-- Strict AND-based verification & replacement of products_status_check
DO $$
DECLARE
  v_invalid_count integer;
  v_match_count integer;
  v_condef text;
  v_norm text;
BEGIN
  SELECT count(*) INTO v_invalid_count
  FROM public.products
  WHERE status IS NULL OR status NOT IN ('draft', 'published', 'archived');

  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: % row(s) in public.products have NULL or unexpected status values.', v_invalid_count;
  END IF;

  SELECT count(*), min(pg_get_constraintdef(oid))
  INTO v_match_count, v_condef
  FROM pg_constraint
  WHERE conrelid = 'public.products'::regclass
    AND contype = 'c'
    AND conname = 'products_status_check';

  IF v_match_count <> 1 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: expected exactly 1 products_status_check constraint on public.products, found %.', v_match_count;
  END IF;

  v_norm := regexp_replace(lower(v_condef), '\s+', '', 'g');
  IF v_norm NOT LIKE '%status%' OR (
       v_norm <> 'check((status=any(array[''draft''::text,''published''::text])))'
   AND v_norm <> 'check((status=any(array[''draft''::text,''published''::text,''archived''::text])))'
   AND v_norm <> 'check((statusin(''draft'',''published'')))'
  ) THEN
    RAISE EXCEPTION 'Migration 0015 aborted: unexpected products_status_check definition: %', v_condef;
  END IF;

  ALTER TABLE public.products DROP CONSTRAINT products_status_check;
END $$;

ALTER TABLE public.products
  ADD CONSTRAINT products_status_check
  CHECK (status IN ('draft', 'published', 'archived'));

CREATE INDEX IF NOT EXISTS idx_products_category_id ON public.products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_featured ON public.products (is_featured) WHERE status = 'published';

-- Enforce visibility alongside status in RLS (split anon vs authenticated; retains products_admin_write)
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

-- Enforce visibility on product_variants (retains variants_staff_admin_write)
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
-- 3. Extend public.collections (retains collections_admin_write)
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
-- 4. Extend public.site_settings (retains site_settings_public_read & site_settings_admin_write)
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
    CHECK (
      cta_href = ''
      OR (
        cta_href !~ '([[:space:]]|\\|[\x00-\x1F\x7F]|%[01][0-9a-fA-F]|%7[fF]|^/%2[fF]|^/%5[cC])'
        AND (
          cta_href ~ '^/([^/\\].*)?$'
          OR cta_href ~ '^https://([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}(:([1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?(/[^\s\\]*)?$'
        )
      )
    ),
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
-- 6. Media Relationship Refinements on public.media_assets (retains existing media RLS)
-- =============================================================================
ALTER TABLE public.media_assets
  ADD COLUMN IF NOT EXISTS media_role text NOT NULL DEFAULT 'gallery'
    CHECK (media_role IN ('primary', 'gallery', 'thumbnail', 'banner_desktop', 'banner_mobile', 'feature', 'layer', 'model', 'brand')),
  ADD COLUMN IF NOT EXISTS alt_text text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL;

-- Strict AND-based verification & replacement of media_assets_category_check
DO $$
DECLARE
  v_invalid_count integer;
  v_match_count integer;
  v_condef text;
  v_norm text;
BEGIN
  SELECT count(*) INTO v_invalid_count
  FROM public.media_assets
  WHERE category IS NULL OR category NOT IN (
    'gallery', 'thumbnail', 'feature', 'model', 'layer',
    'collection', 'branding', 'homepage', 'admin', 'temporary'
  );

  IF v_invalid_count > 0 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: % row(s) in public.media_assets have NULL or unexpected category values.', v_invalid_count;
  END IF;

  SELECT count(*), min(pg_get_constraintdef(oid))
  INTO v_match_count, v_condef
  FROM pg_constraint
  WHERE conrelid = 'public.media_assets'::regclass
    AND contype = 'c'
    AND conname = 'media_assets_category_check';

  IF v_match_count <> 1 THEN
    RAISE EXCEPTION 'Migration 0015 aborted: expected exactly 1 media_assets_category_check constraint, found %.', v_match_count;
  END IF;

  v_norm := regexp_replace(lower(v_condef), '\s+', '', 'g');
  IF v_norm NOT LIKE '%category%' OR (
       v_norm <> 'check((category=any(array[''gallery''::text,''thumbnail''::text,''feature''::text,''model''::text,''layer''::text,''collection''::text,''branding''::text,''admin''::text,''temporary''::text])))'
   AND v_norm <> 'check((category=any(array[''gallery''::text,''thumbnail''::text,''feature''::text,''model''::text,''layer''::text,''collection''::text,''branding''::text,''homepage''::text,''admin''::text,''temporary''::text])))'
  ) THEN
    RAISE EXCEPTION 'Migration 0015 aborted: unexpected media_assets_category_check definition: %', v_condef;
  END IF;

  ALTER TABLE public.media_assets DROP CONSTRAINT media_assets_category_check;
END $$;

ALTER TABLE public.media_assets
  ADD CONSTRAINT media_assets_category_check
  CHECK (category IN ('gallery', 'thumbnail', 'feature', 'model', 'layer', 'collection', 'branding', 'homepage', 'admin', 'temporary'));

CREATE INDEX IF NOT EXISTS idx_media_assets_collection_role
  ON public.media_assets (collection_id, media_role, sort_order)
  WHERE status = 'active';

-- =============================================================================
-- 7. Post-Migration Schema, Default, CHECK, and Foreign-Key Verification
-- =============================================================================
DO $$
DECLARE
  v_bad_col text;
  v_missing_check text;
  v_missing_fk text;
BEGIN
  -- 7a. Verify all 26 added columns exist with exact data_type, is_nullable, and default
  SELECT
    expected.table_name || '.' || expected.column_name ||
    CASE WHEN c.column_name IS NULL THEN ' (missing)' ELSE ' (type/nullability/default mismatch)' END
  INTO v_bad_col
  FROM (VALUES
    ('products', 'short_description', 'text', 'NO', '''''::text'),
    ('products', 'brand', 'text', 'NO', '''WHELL''::text'),
    ('products', 'sale_price', 'integer', 'YES', NULL),
    ('products', 'sku', 'text', 'NO', '''''::text'),
    ('products', 'category_id', 'text', 'YES', NULL),
    ('products', 'is_featured', 'boolean', 'NO', 'false'),
    ('products', 'is_new_arrival', 'boolean', 'NO', 'false'),
    ('products', 'is_bestseller', 'boolean', 'NO', 'false'),
    ('products', 'visibility', 'text', 'NO', '''public''::text'),
    ('products', 'seo_title', 'text', 'NO', '''''::text'),
    ('products', 'seo_description', 'text', 'NO', '''''::text'),
    ('collections', 'banner_media_id', 'uuid', 'YES', NULL),
    ('collections', 'thumbnail_media_id', 'uuid', 'YES', NULL),
    ('collections', 'display_order', 'integer', 'NO', '0'),
    ('collections', 'is_visible', 'boolean', 'NO', 'true'),
    ('collections', 'seo_title', 'text', 'NO', '''''::text'),
    ('collections', 'seo_description', 'text', 'NO', '''''::text'),
    ('site_settings', 'store_name', 'text', 'NO', '''WHELL''::text'),
    ('site_settings', 'currency', 'text', 'NO', '''INR''::text'),
    ('site_settings', 'logo_media_id', 'uuid', 'YES', NULL),
    ('site_settings', 'favicon_media_id', 'uuid', 'YES', NULL),
    ('site_settings', 'navigation', 'jsonb', 'NO', '''[]''::jsonb'),
    ('site_settings', 'footer', 'jsonb', 'NO', '''{}''::jsonb'),
    ('media_assets', 'media_role', 'text', 'NO', '''gallery''::text'),
    ('media_assets', 'alt_text', 'text', 'NO', '''''::text'),
    ('media_assets', 'variant_id', 'uuid', 'YES', NULL)
  ) AS expected(table_name, column_name, data_type, is_nullable, expected_default)
  LEFT JOIN information_schema.columns c
    ON c.table_schema = 'public'
   AND c.table_name = expected.table_name
   AND c.column_name = expected.column_name
  WHERE c.column_name IS NULL
     OR c.data_type <> expected.data_type
     OR c.is_nullable <> expected.is_nullable
     OR (expected.expected_default IS NOT NULL AND c.column_default IS DISTINCT FROM expected.expected_default)
     OR (expected.expected_default IS NULL AND c.column_default IS NOT NULL)
  LIMIT 1;

  IF v_bad_col IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 0015 verification failed on column: %', v_bad_col;
  END IF;

  -- 7b. Verify required CHECK constraints exist AND match expected semantics
  SELECT req.tbl || '.' || req.cname INTO v_missing_check
  FROM (VALUES
    ('public.categories', 'categories_no_self_parent', '%parent_id%<>%id%'),
    ('public.products', 'products_status_check', '%''draft''%''published''%''archived''%'),
    ('public.media_assets', 'media_assets_category_check', '%''homepage''%''temporary''%')
  ) AS req(tbl, cname, def_like)
  LEFT JOIN pg_constraint con
    ON con.conrelid = req.tbl::regclass
   AND con.contype = 'c'
   AND con.conname = req.cname
   AND regexp_replace(lower(pg_get_constraintdef(con.oid)), '\s+', '', 'g') LIKE req.def_like
  WHERE con.oid IS NULL
  LIMIT 1;

  IF v_missing_check IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 0015 verification failed: missing or unexpected CHECK constraint %', v_missing_check;
  END IF;

  -- Verify inline CHECK constraints exist on new constrained columns
  SELECT req.tbl || '.' || req.col INTO v_missing_check
  FROM (VALUES
    ('public.products', 'sale_price', '%sale_price%>=0%'),
    ('public.products', 'visibility', '%''public''%''hidden''%''unlisted''%'),
    ('public.homepage_sections', 'section_type', '%''hero''%''custom''%'),
    ('public.homepage_sections', 'cta_href', '%https://%'),
    ('public.media_assets', 'media_role', '%''primary''%''brand''%')
  ) AS req(tbl, col, def_like)
  LEFT JOIN pg_constraint con
    ON con.conrelid = req.tbl::regclass
   AND con.contype = 'c'
   AND regexp_replace(lower(pg_get_constraintdef(con.oid)), '\s+', '', 'g') LIKE req.def_like
  WHERE con.oid IS NULL
  LIMIT 1;

  IF v_missing_check IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 0015 verification failed: missing or unexpected column CHECK on %', v_missing_check;
  END IF;

  -- 7c. Verify all 10 exact single-column foreign keys (source table, source col, ref table, ref 'id')
  SELECT req.tbl || '.' || req.col || ' -> ' || req.ref_tbl || '(id)' INTO v_missing_fk
  FROM (VALUES
    ('public.categories', 'thumbnail_media_id', 'public.media_assets'),
    ('public.categories', 'parent_id', 'public.categories'),
    ('public.products', 'category_id', 'public.categories'),
    ('public.collections', 'banner_media_id', 'public.media_assets'),
    ('public.collections', 'thumbnail_media_id', 'public.media_assets'),
    ('public.site_settings', 'logo_media_id', 'public.media_assets'),
    ('public.site_settings', 'favicon_media_id', 'public.media_assets'),
    ('public.homepage_sections', 'desktop_media_id', 'public.media_assets'),
    ('public.homepage_sections', 'mobile_media_id', 'public.media_assets'),
    ('public.media_assets', 'variant_id', 'public.product_variants')
  ) AS req(tbl, col, ref_tbl)
  LEFT JOIN pg_constraint con
    ON con.conrelid = req.tbl::regclass
   AND con.contype = 'f'
   AND con.confrelid = req.ref_tbl::regclass
   AND array_length(con.conkey, 1) = 1
   AND array_length(con.confkey, 1) = 1
   AND EXISTS (
     SELECT 1
     FROM pg_attribute a
     WHERE a.attrelid = con.conrelid
       AND a.attnum = con.conkey[1]
       AND a.attname = req.col
   )
   AND EXISTS (
     SELECT 1
     FROM pg_attribute ra
     WHERE ra.attrelid = con.confrelid
       AND ra.attnum = con.confkey[1]
       AND ra.attname = 'id'
   )
  WHERE con.oid IS NULL
  LIMIT 1;

  IF v_missing_fk IS NOT NULL THEN
    RAISE EXCEPTION 'Migration 0015 verification failed: missing foreign key %', v_missing_fk;
  END IF;
END $$;

COMMIT;
