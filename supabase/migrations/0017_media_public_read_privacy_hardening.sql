-- Migration 0017: Media Public Read Privacy Hardening (Canonical Record)
-- Target Supabase Project: gaevrblykunymdothkoi
-- Status: ALREADY MANUALLY APPLIED IN PRODUCTION via Supabase SQL Editor.
-- DO NOT RE-EXECUTE against gaevrblykunymdothkoi. Reconcile history via
-- `supabase migration repair --status applied 0017 --db-url "$PROD_DB_URL"`.

BEGIN;

DROP POLICY IF EXISTS "media_public_active_read" ON public.media_assets;

CREATE POLICY "media_public_active_read"
ON public.media_assets
FOR SELECT
TO anon, authenticated
USING (
  status = 'active'
  AND is_public = true
  AND category NOT IN ('admin', 'temporary')
);

COMMIT;
