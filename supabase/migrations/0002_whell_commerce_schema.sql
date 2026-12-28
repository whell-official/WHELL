-- WHELL Commerce Schema and Hardened RLS
-- Idempotent & non-destructive migration.

-- 1. Staff/Admin role helper in non-exposed `private` schema
create or replace function private.has_staff_or_admin_role()
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role in ('staff', 'admin', 'super_admin')
      and is_active = true
  );
$$;

-- 2. Collections
create table if not exists public.collections (
  id text primary key,
  slug text not null unique,
  name text not null,
  drop_label text not null default '',
  description text not null default '',
  image_url text not null default '',
  status text not null default 'published' check (status in ('draft', 'published', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_collections_updated_at on public.collections;
create trigger trg_collections_updated_at
  before update on public.collections
  for each row execute function private.set_updated_at();

-- 3. Products
create table if not exists public.products (
  id text primary key,
  slug text not null unique,
  name text not null,
  description text not null default '',
  collection_id text not null references public.collections(id) on delete restrict,
  category text not null default 'Runner',
  price integer check (price is null or price >= 0),
  price_is_sample boolean not null default false,
  currency text not null default 'INR',
  colors jsonb not null default '[]'::jsonb,
  images jsonb not null default '[]'::jsonb,
  model_url text,
  poster_url text not null default '',
  layers jsonb not null default '[]'::jsonb,
  features jsonb not null default '[]'::jsonb,
  materials text,
  care text,
  on_foot_images jsonb not null default '[]'::jsonb,
  release_date text,
  theme jsonb not null default '{}'::jsonb,
  is_home_demo boolean not null default false,
  status text not null default 'published' check (status in ('draft', 'published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_collection_id on public.products (collection_id);
create index if not exists idx_products_status on public.products (status);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
  before update on public.products
  for each row execute function private.set_updated_at();

-- 4. Product Variants (size + stock)
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products(id) on delete cascade,
  size text not null,
  color text not null default '',
  sku text not null default '',
  stock integer not null default 0 check (stock >= 0),
  reserved integer not null default 0 check (reserved >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, size)
);

create index if not exists idx_product_variants_product_id on public.product_variants (product_id);

drop trigger if exists trg_product_variants_updated_at on public.product_variants;
create trigger trg_product_variants_updated_at
  before update on public.product_variants
  for each row execute function private.set_updated_at();

-- 5. Storefront Site Settings (single row 'default')
create table if not exists public.site_settings (
  id text primary key default 'default',
  announcement jsonb not null default '["WHELL","FIT RAT","DROP 001"]'::jsonb,
  tagline text not null default 'leave a legacy',
  hero jsonb not null default '{}'::jsonb,
  positioning text not null default '',
  featured_product_ids jsonb not null default '[]'::jsonb,
  delivery_note text not null default '',
  contact_email text not null default '',
  socials jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_site_settings_updated_at on public.site_settings;
create trigger trg_site_settings_updated_at
  before update on public.site_settings
  for each row execute function private.set_updated_at();

-- 6. Orders & Order Items (direct client INSERT revoked; created via atomic RPC)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  user_id uuid references auth.users(id) on delete set null,
  customer_name text not null,
  customer_email text not null,
  customer_phone text not null default '',
  shipping_address jsonb not null default '{}'::jsonb,
  subtotal integer not null check (subtotal >= 0),
  status text not null default 'placed'
    check (status in ('placed', 'packed', 'shipped', 'delivered', 'cancelled')),
  payment_status text not null default 'demo'
    check (payment_status in ('demo', 'pending', 'paid', 'failed', 'refunded')),
  is_demo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_user_id on public.orders (user_id);
create index if not exists idx_orders_created_at on public.orders (created_at desc);

drop trigger if exists trg_orders_updated_at on public.orders;
create trigger trg_orders_updated_at
  before update on public.orders
  for each row execute function private.set_updated_at();

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id text not null references public.products(id) on delete restrict,
  product_name text not null,
  size text not null,
  qty integer not null check (qty >= 1 and qty <= 10),
  unit_price integer not null check (unit_price >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order_id on public.order_items (order_id);

-- 7. Media Assets & Audit Logs
create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  object_key text not null unique,
  url text not null,
  kind text not null check (kind in ('image', 'glb', 'video', 'document')),
  mime text not null,
  size_bytes bigint not null check (size_bytes >= 0),
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  actor_email text not null default '',
  action text not null,
  resource text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_created_at on public.audit_logs (created_at desc);

-- 8. Row Level Security & Least-Privilege Grants
alter table public.collections enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.site_settings enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.media_assets enable row level security;
alter table public.audit_logs enable row level security;

grant select on public.collections, public.products, public.product_variants, public.site_settings to anon, authenticated;
grant insert, update, delete on public.collections, public.products, public.product_variants, public.site_settings to authenticated;

revoke all on table public.orders, public.order_items from anon;
revoke insert, delete on table public.orders from authenticated;
revoke insert, update, delete on table public.order_items from authenticated;
grant select, update on table public.orders to authenticated;
grant select on table public.order_items to authenticated;

revoke all on table public.media_assets, public.audit_logs from anon;
grant select, insert, delete on table public.media_assets to authenticated;
grant select, insert on table public.audit_logs to authenticated;

-- Collections policies
drop policy if exists "collections_public_read" on public.collections;
create policy "collections_public_read"
  on public.collections for select
  to anon, authenticated
  using (status = 'published' or private.has_staff_or_admin_role());

drop policy if exists "collections_admin_write" on public.collections;
create policy "collections_admin_write"
  on public.collections for all
  to authenticated
  using (private.has_admin_role())
  with check (private.has_admin_role());

-- Products policies
drop policy if exists "products_public_read" on public.products;
create policy "products_public_read"
  on public.products for select
  to anon, authenticated
  using (status = 'published' or private.has_staff_or_admin_role());

drop policy if exists "products_admin_write" on public.products;
create policy "products_admin_write"
  on public.products for all
  to authenticated
  using (private.has_admin_role())
  with check (private.has_admin_role());

-- Variants policies
drop policy if exists "variants_public_read" on public.product_variants;
create policy "variants_public_read"
  on public.product_variants for select
  to anon, authenticated
  using (
    exists (
      select 1 from public.products p
      where p.id = product_id and (p.status = 'published' or private.has_staff_or_admin_role())
    )
  );

drop policy if exists "variants_staff_admin_write" on public.product_variants;
create policy "variants_staff_admin_write"
  on public.product_variants for all
  to authenticated
  using (private.has_staff_or_admin_role())
  with check (private.has_staff_or_admin_role());

-- Site settings policies
drop policy if exists "site_settings_public_read" on public.site_settings;
create policy "site_settings_public_read"
  on public.site_settings for select
  to anon, authenticated
  using (true);

drop policy if exists "site_settings_admin_write" on public.site_settings;
create policy "site_settings_admin_write"
  on public.site_settings for all
  to authenticated
  using (private.has_admin_role())
  with check (private.has_admin_role());

-- Orders policies
drop policy if exists "orders_select_own_or_staff" on public.orders;
create policy "orders_select_own_or_staff"
  on public.orders for select
  to authenticated
  using ((select auth.uid()) = user_id or private.has_staff_or_admin_role());

drop policy if exists "orders_update_staff" on public.orders;
create policy "orders_update_staff"
  on public.orders for update
  to authenticated
  using (private.has_staff_or_admin_role())
  with check (private.has_staff_or_admin_role());

drop policy if exists "order_items_select_own_or_staff" on public.order_items;
create policy "order_items_select_own_or_staff"
  on public.order_items for select
  to authenticated
  using (
    private.has_staff_or_admin_role()
    or exists (
      select 1 from public.orders o
      where o.id = order_id and o.user_id = (select auth.uid())
    )
  );

-- Media & audit log policies
drop policy if exists "media_staff_read" on public.media_assets;
create policy "media_staff_read"
  on public.media_assets for select
  to authenticated
  using (private.has_staff_or_admin_role());

drop policy if exists "media_admin_write" on public.media_assets;
create policy "media_admin_write"
  on public.media_assets for all
  to authenticated
  using (private.has_admin_role())
  with check (private.has_admin_role());

drop policy if exists "audit_admin_read" on public.audit_logs;
create policy "audit_admin_read"
  on public.audit_logs for select
  to authenticated
  using (private.has_admin_role());

drop policy if exists "audit_staff_insert" on public.audit_logs;
create policy "audit_staff_insert"
  on public.audit_logs for insert
  to authenticated
  with check (private.has_staff_or_admin_role());
