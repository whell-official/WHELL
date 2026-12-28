-- PROPOSED MIGRATION (DO NOT APPLY DURING PHASE D.1A)
-- Target for Phase D.1B: extend public.media_assets for R2 object tracking,
-- product/layer associations, two-phase presigned upload confirmation, and sorting.

alter table public.media_assets
  add column if not exists product_id text references public.products(id) on delete set null,
  add column if not exists collection_id text references public.collections(id) on delete set null,
  add column if not exists category text not null default 'gallery'
    check (category in ('gallery', 'thumbnail', 'feature', 'model', 'layer', 'collection', 'branding', 'admin')),
  add column if not exists original_filename text not null default '',
  add column if not exists status text not null default 'pending'
    check (status in ('pending', 'active', 'deleted')),
  add column if not exists sort_order integer not null default 0,
  add column if not exists layer_mesh_name text,
  add column if not exists is_public boolean not null default false,
  add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_media_assets_product_category
  on public.media_assets (product_id, category, sort_order)
  where status = 'active';

create index if not exists idx_media_assets_status
  on public.media_assets (status);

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
drop policy if exists "media_public_active_read" on public.media_assets;
create policy "media_public_active_read"
  on public.media_assets for select
  to anon, authenticated
  using (
    (status = 'active' and is_public = true)
    or private.has_staff_or_admin_role()
  );
