alter table public.orders
  add column if not exists idempotency_key text;

create unique index if not exists idx_orders_idempotency_key
  on public.orders (idempotency_key)
  where idempotency_key is not null;

revoke update on table public.orders from authenticated;
drop policy if exists "orders_update_staff" on public.orders;
drop function if exists private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, boolean);
