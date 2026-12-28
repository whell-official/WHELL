-- PROPOSED SECURITY REMEDIATION MIGRATION (DO NOT APPLY AUTOMATICALLY)
-- Separate from Migration 0013. Review against live schema before applying.

-- 1. Revoke unnecessary and dangerous table privileges on public.media_assets
--    TRUNCATE bypasses PostgreSQL Row Level Security (RLS) completely.
REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLE public.media_assets FROM authenticated;
REVOKE ALL ON TABLE public.media_assets FROM PUBLIC;

-- 2. Revoke default PUBLIC/anon EXECUTE on private admin-only helpers
--    (These are never referenced in anon-accessible RLS policies.)
REVOKE ALL ON FUNCTION private.has_admin_role() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.is_super_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.has_admin_role() TO authenticated;
GRANT EXECUTE ON FUNCTION private.is_super_admin() TO authenticated;

-- 3. Note on private.has_staff_or_admin_role():
--    Do NOT revoke EXECUTE from anon on private.has_staff_or_admin_role() until
--    anon-facing policies from 0002 (collections_public_read, products_public_read,
--    variants_public_read) are split so anon never evaluates private.has_staff_or_admin_role().
--    Once those policies are split, run:
--      REVOKE ALL ON FUNCTION private.has_staff_or_admin_role() FROM PUBLIC, anon;
--      GRANT EXECUTE ON FUNCTION private.has_staff_or_admin_role() TO authenticated;
