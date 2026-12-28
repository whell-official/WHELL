-- WHELL Unified Authentication & RBAC Migration
-- Apply in Supabase Dashboard -> SQL Editor (or via supabase db push).
-- Idempotent and safe to re-run.

-- 1. Non-exposed schema for internal SECURITY DEFINER helpers
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- 2. User profiles (display data only — never used for authorization)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  phone text not null default '',
  marketing_updates boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Ensure columns exist if public.profiles was created earlier with a different schema
alter table public.profiles add column if not exists email text not null default '';
alter table public.profiles add column if not exists full_name text not null default '';
alter table public.profiles add column if not exists phone text not null default '';
alter table public.profiles add column if not exists marketing_updates boolean not null default false;
alter table public.profiles add column if not exists created_at timestamptz not null default now();
alter table public.profiles add column if not exists updated_at timestamptz not null default now();

-- 3. Normalized role assignments (single source of truth for RBAC)
create table if not exists public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  role text not null default 'customer'
    check (role in ('customer', 'staff', 'admin', 'super_admin')),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_roles_role on public.user_roles (role) where is_active = true;

-- 4. updated_at maintenance trigger
create or replace function private.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

drop trigger if exists trg_user_roles_updated_at on public.user_roles;
create trigger trg_user_roles_updated_at
  before update on public.user_roles
  for each row execute function private.set_updated_at();

-- 5. Internal RBAC helper functions (in non-exposed `private` schema)
create or replace function private.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role = 'super_admin'
      and is_active = true
  );
$$;

create or replace function private.has_admin_role()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.user_roles
    where user_id = (select auth.uid())
      and role in ('admin', 'super_admin')
      and is_active = true
  );
$$;

-- 6. Automatically create profile + 'customer' role on signup
--    NEVER trusts any role claim from user_metadata.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  insert into public.profiles (id, email, full_name, phone, marketing_updates)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(left(new.raw_user_meta_data ->> 'name', 80), ''),
    coalesce(left(new.raw_user_meta_data ->> 'phone', 20), ''),
    coalesce((new.raw_user_meta_data ->> 'updates')::boolean, false)
  )
  on conflict (id) do nothing;

  insert into public.user_roles (user_id, role, is_active)
  values (new.id, 'customer', true)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- 7. Backfill any existing auth.users rows safely as 'customer'
insert into public.profiles (id, email, full_name, phone, marketing_updates)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(left(u.raw_user_meta_data ->> 'name', 80), ''),
  coalesce(left(u.raw_user_meta_data ->> 'phone', 20), ''),
  coalesce((u.raw_user_meta_data ->> 'updates')::boolean, false)
from auth.users u
on conflict (id) do nothing;

insert into public.user_roles (user_id, role, is_active)
select u.id, 'customer', true
from auth.users u
on conflict (user_id) do nothing;

-- 8. Row Level Security (mandatory on all exposed tables)
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;

-- Revoke anon access explicitly; grant least-privilege to authenticated
revoke all on table public.profiles from anon;
revoke all on table public.user_roles from anon;
grant select, update on table public.profiles to authenticated;
grant select, insert, update, delete on table public.user_roles to authenticated;

-- profiles policies
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  to authenticated
  using ((select auth.uid()) = id);

drop policy if exists "profiles_select_admin" on public.profiles;
create policy "profiles_select_admin"
  on public.profiles for select
  to authenticated
  using (private.has_admin_role());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- user_roles policies
drop policy if exists "user_roles_select_own" on public.user_roles;
create policy "user_roles_select_own"
  on public.user_roles for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_roles_select_admin" on public.user_roles;
create policy "user_roles_select_admin"
  on public.user_roles for select
  to authenticated
  using (private.has_admin_role());

-- Only super_admin may create, update, or delete role assignments.
-- Customers, staff, and regular admins CANNOT escalate privileges.
drop policy if exists "user_roles_insert_super_admin" on public.user_roles;
create policy "user_roles_insert_super_admin"
  on public.user_roles for insert
  to authenticated
  with check (private.is_super_admin());

drop policy if exists "user_roles_update_super_admin" on public.user_roles;
create policy "user_roles_update_super_admin"
  on public.user_roles for update
  to authenticated
  using (private.is_super_admin())
  with check (private.is_super_admin());

drop policy if exists "user_roles_delete_super_admin" on public.user_roles;
create policy "user_roles_delete_super_admin"
  on public.user_roles for delete
  to authenticated
  using (private.is_super_admin());

-- ============================================================================
-- To promote your first super_admin manually in Supabase SQL Editor:
--
--   update public.user_roles
--   set role = 'super_admin', is_active = true
--   where user_id = (select id from auth.users where email = 'YOU@DOMAIN.COM');
--
-- Do NOT hardcode admin emails in application source code.
-- ============================================================================
