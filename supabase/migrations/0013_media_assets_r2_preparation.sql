-- Migration 0013: Extend public.media_assets for R2 object tracking,
-- product/layer associations, two-phase presigned upload confirmation, and sorting.
-- Idempotent & non-destructive. DO NOT apply automatically to production without review.

alter table public.media_assets
  add column if not exists product_id text references public.products(id) on delete set null,
  add column if not exists collection_id text references public.collections(id) on delete set null,
  add column if not exists category text not null default 'gallery'
    check (category in ('gallery', 'thumbnail', 'feature', 'model', 'layer', 'collection', 'branding', 'admin', 'temporary')),
  add column if not exists original_filename text not null default '',
  add column if not exists status text not null default 'pending'
    check (status in ('pending', 'active', 'deleted')),
  add column if not exists sort_order integer not null default 0,
  add column if not exists layer_mesh_name text,
  add column if not exists is_public boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

-- Note: existing rows receive status = 'pending' and is_public = false by default,
-- preventing any existing media from becoming publicly accessible unintentionally.

create index if not exists idx_media_assets_product_category
  on public.media_assets (product_id, category, sort_order)
  where status = 'active';

create index if not exists idx_media_assets_status
  on public.media_assets (status);

create index if not exists idx_media_assets_uploaded_by_status
  on public.media_assets (uploaded_by, status)
  where status = 'pending';

create index if not exists idx_media_assets_category_status
  on public.media_assets (category, status, created_at desc);

drop trigger if exists trg_media_assets_updated_at on public.media_assets;
create trigger trg_media_assets_updated_at
  before update on public.media_assets
  for each row execute function private.set_updated_at();

-- Grant UPDATE on public.media_assets to authenticated so admins can confirm/update
-- pending uploads (guarded by media_admin_write RLS policy).
grant select, insert, update, delete on table public.media_assets to authenticated;
grant select on table public.media_assets to anon;

-- Allow anon/customer read ONLY for active, public assets.
-- Pending, deleted, or private assets remain restricted to staff/admin via media_staff_read.
-- Permissive policy OR behavior:
--   anon: only (status = 'active' and is_public = true)
--   authenticated customer: only (status = 'active' and is_public = true)
--   authenticated staff: media_staff_read allows all rows (read-only)
--   authenticated admin/super_admin: media_admin_write allows full CRUD
DROP POLICY IF EXISTS "media_public_active_read" ON public.media_assets;

CREATE POLICY "media_public_active_read"
ON public.media_assets
FOR SELECT
TO anon, authenticated
USING (
  status = 'active'
  AND is_public = true
);

-- Rollback considerations:
-- 1. drop policy if exists "media_public_active_read" on public.media_assets;
-- 2. revoke select on table public.media_assets from anon;
-- 3. revoke update on table public.media_assets from authenticated;
-- 4. drop trigger if exists trg_media_assets_updated_at on public.media_assets;
-- 5. drop indexes idx_media_assets_product_category, idx_media_assets_status,
--    idx_media_assets_uploaded_by_status, idx_media_assets_category_status;
-- 6. alter table public.media_assets drop column if exists ... (only if no data depends on them).
