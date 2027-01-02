-- Migration 0018 (PROPOSED - DO NOT APPLY TO PRODUCTION WITHOUT REVIEW & APPROVAL)
-- Phase 8C / 8C.2: TEST-MODE-ONLY Razorpay payments, explicit orders.payment_mode,
-- atomic payment/cancellation lock serialization, recoverable webhook idempotency,
-- and abandoned test-order expiry.

BEGIN;

-- 1. Explicit payment_mode discriminator + expiry timestamp on public.orders
alter table public.orders
  add column if not exists payment_mode text not null default 'demo'
    check (payment_mode in ('demo', 'razorpay_test')),
  add column if not exists expires_at timestamptz;

-- Preserve historical order classification cleanly.
update public.orders
set payment_mode = case when is_demo then 'demo' else 'razorpay_test' end
where payment_mode = 'demo';

create index if not exists idx_orders_payment_mode_status
  on public.orders (payment_mode, status, payment_status, created_at desc);

create index if not exists idx_orders_pending_expiry
  on public.orders (expires_at)
  where payment_mode = 'razorpay_test' and status = 'placed' and payment_status in ('pending', 'failed');

-- 2. Payment attempts & recoverable webhook events
create table if not exists public.payment_attempts (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  provider text not null default 'razorpay'
    check (provider in ('razorpay')),
  mode text not null default 'test'
    check (mode in ('test')),
  razorpay_order_id text not null unique,
  razorpay_payment_id text,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'created'
    check (status in ('created', 'pending', 'authorized', 'captured', 'failed', 'cancelled', 'expired', 'refunded')),
  failure_reason text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_attempts_order_id
  on public.payment_attempts (order_id, created_at desc);

create index if not exists idx_payment_attempts_user_id
  on public.payment_attempts (user_id, created_at desc);

create unique index if not exists idx_payment_attempts_payment_id
  on public.payment_attempts (razorpay_payment_id)
  where razorpay_payment_id is not null;

create unique index if not exists idx_payment_attempts_active_order
  on public.payment_attempts (order_id)
  where status in ('created', 'pending', 'authorized', 'captured');

drop trigger if exists trg_payment_attempts_updated_at on public.payment_attempts;
create trigger trg_payment_attempts_updated_at
  before update on public.payment_attempts
  for each row execute function private.set_updated_at();

create table if not exists public.payment_webhook_events (
  id uuid primary key default gen_random_uuid(),
  event_id text not null unique,
  provider text not null default 'razorpay'
    check (provider in ('razorpay')),
  event_type text not null,
  razorpay_order_id text,
  razorpay_payment_id text,
  payload_hash text not null,
  status text not null default 'received'
    check (status in ('received', 'processing', 'processed', 'failed')),
  attempt_count integer not null default 1 check (attempt_count >= 1),
  lease_token uuid,
  locked_until timestamptz,
  last_error text,
  processed_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payment_webhook_events_order_id
  on public.payment_webhook_events (razorpay_order_id)
  where razorpay_order_id is not null;

drop trigger if exists trg_payment_webhook_events_updated_at on public.payment_webhook_events;
create trigger trg_payment_webhook_events_updated_at
  before update on public.payment_webhook_events
  for each row execute function private.set_updated_at();

alter table public.payment_attempts enable row level security;
alter table public.payment_webhook_events enable row level security;

revoke all on table public.payment_attempts from anon, authenticated;
grant select on table public.payment_attempts to authenticated;

revoke all on table public.payment_webhook_events from anon, authenticated;
grant select on table public.payment_webhook_events to authenticated;

drop policy if exists "payment_attempts_select_own_or_staff" on public.payment_attempts;
create policy "payment_attempts_select_own_or_staff"
  on public.payment_attempts for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    or private.has_staff_or_admin_role()
  );

drop policy if exists "payment_webhook_events_admin_read" on public.payment_webhook_events;
create policy "payment_webhook_events_admin_read"
  on public.payment_webhook_events for select
  to authenticated
  using (private.has_admin_role());

-- 3. Replace place_order_atomic & place_order cleanly (drop prior 9-arg / 8-arg overloads to prevent SQLSTATE 42725)
drop function if exists public.place_order(text, text, text, text, jsonb, jsonb, text, boolean);
drop function if exists private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, text, boolean);

create or replace function private.place_order_atomic(
  p_order_number text,
  p_user_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_shipping_address jsonb,
  p_items jsonb,
  p_idempotency_key text default null,
  p_is_demo boolean default true,
  p_payment_mode text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing record;
  v_order_id uuid;
  v_item jsonb;
  v_product record;
  v_variant record;
  v_qty integer;
  v_subtotal integer := 0;
  v_key text := nullif(pg_catalog.btrim(coalesce(p_idempotency_key, '')), '');
  v_mode text := coalesce(
    nullif(pg_catalog.btrim(p_payment_mode), ''),
    case when p_is_demo then 'demo' else 'razorpay_test' end
  );
  v_is_demo boolean := (v_mode = 'demo');
  v_expires_at timestamptz := case when v_mode = 'razorpay_test' then now() + interval '30 minutes' else null end;
begin
  if p_user_id is null then
    raise exception 'Authentication required';
  end if;

  if v_mode not in ('demo', 'razorpay_test') then
    raise exception 'Invalid payment mode';
  end if;

  if v_key is not null then
    select id, order_number, subtotal, user_id
    into v_existing
    from public.orders
    where idempotency_key = v_key;

    if found then
      if v_existing.user_id <> p_user_id then
        raise exception 'Idempotency key conflict';
      end if;
      return pg_catalog.jsonb_build_object(
        'order_id', v_existing.id,
        'order_number', v_existing.order_number,
        'subtotal', v_existing.subtotal,
        'duplicate', true
      );
    end if;
  end if;

  if p_items is null or pg_catalog.jsonb_array_length(p_items) = 0 or pg_catalog.jsonb_array_length(p_items) > 20 then
    raise exception 'Invalid items';
  end if;

  begin
    insert into public.orders (
      order_number, user_id, customer_name, customer_email, customer_phone,
      shipping_address, subtotal, status, payment_status, is_demo, payment_mode, expires_at, idempotency_key
    ) values (
      p_order_number, p_user_id, p_customer_name, p_customer_email, coalesce(p_customer_phone, ''),
      coalesce(p_shipping_address, '{}'::jsonb), 0, 'placed',
      case when v_is_demo then 'demo' else 'pending' end,
      v_is_demo, v_mode, v_expires_at, v_key
    )
    returning id into v_order_id;
  exception
    when unique_violation then
      if v_key is not null then
        select id, order_number, subtotal, user_id
        into v_existing
        from public.orders
        where idempotency_key = v_key;

        if found then
          if v_existing.user_id <> p_user_id then
            raise exception 'Idempotency key conflict';
          end if;
          return pg_catalog.jsonb_build_object(
            'order_id', v_existing.id,
            'order_number', v_existing.order_number,
            'subtotal', v_existing.subtotal,
            'duplicate', true
          );
        end if;
      end if;
      raise;
  end;

  for v_item in select * from pg_catalog.jsonb_array_elements(p_items)
  loop
    v_qty := (v_item ->> 'qty')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 5 then
      raise exception 'Invalid item quantity';
    end if;

    select id, name, price, status into v_product
    from public.products
    where id = (v_item ->> 'productId') and status = 'published';

    if not found or v_product.price is null then
      raise exception 'Product unavailable: %', (v_item ->> 'productId');
    end if;

    select id, stock into v_variant
    from public.product_variants
    where product_id = v_product.id and size = (v_item ->> 'size')
    for update;

    if not found or v_variant.stock < v_qty then
      raise exception 'Insufficient stock for % (%)', v_product.name, (v_item ->> 'size');
    end if;

    update public.product_variants
    set stock = stock - v_qty
    where id = v_variant.id;

    insert into public.order_items (order_id, product_id, product_name, size, qty, unit_price)
    values (v_order_id, v_product.id, v_product.name, (v_item ->> 'size'), v_qty, v_product.price);

    v_subtotal := v_subtotal + (v_product.price * v_qty);
  end loop;

  update public.orders set subtotal = v_subtotal where id = v_order_id;

  return pg_catalog.jsonb_build_object(
    'order_id', v_order_id,
    'order_number', p_order_number,
    'subtotal', v_subtotal,
    'payment_mode', v_mode,
    'duplicate', false
  );
end;
$$;

create or replace function public.place_order(
  p_order_number text,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_shipping_address jsonb,
  p_items jsonb,
  p_idempotency_key text default null,
  p_is_demo boolean default true,
  p_payment_mode text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  return private.place_order_atomic(
    p_order_number,
    v_uid,
    p_customer_name,
    p_customer_email,
    p_customer_phone,
    p_shipping_address,
    p_items,
    p_idempotency_key,
    p_is_demo,
    p_payment_mode
  );
end;
$$;

revoke all on function private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, text, boolean, text) from public, anon, authenticated;
grant execute on function private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, text, boolean, text) to service_role;

revoke all on function public.place_order(text, text, text, text, jsonb, jsonb, text, boolean, text) from public, anon;
grant execute on function public.place_order(text, text, text, text, jsonb, jsonb, text, boolean, text) to authenticated;

-- 4. Update update_order_status to serialize with payment_attempts (orders -> payment_attempts -> product_variants)
create or replace function public.update_order_status(
  p_order_id uuid,
  p_next_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_order record;
  v_item record;
  v_has_captured boolean := false;
begin
  if v_uid is null or not private.has_staff_or_admin_role() then
    raise exception 'Forbidden';
  end if;

  if p_next_status not in ('placed', 'packed', 'shipped', 'delivered', 'cancelled') then
    raise exception 'Invalid order status';
  end if;

  -- Canonical lock #1: public.orders
  select id, order_number, status, payment_status into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found';
  end if;

  if v_order.status = p_next_status then
    return pg_catalog.jsonb_build_object('order_id', v_order.id, 'status', v_order.status);
  end if;

  if not (
    (v_order.status = 'placed' and p_next_status in ('packed', 'cancelled')) or
    (v_order.status = 'packed' and p_next_status in ('shipped', 'cancelled')) or
    (v_order.status = 'shipped' and p_next_status = 'delivered')
  ) then
    raise exception 'Transition from % to % is not permitted', v_order.status, p_next_status;
  end if;

  if p_next_status = 'cancelled' then
    -- Canonical lock #2: public.payment_attempts
    select exists(
      select 1 from public.payment_attempts
      where order_id = v_order.id and status = 'captured'
      for update
    ) into v_has_captured;

    if v_order.payment_status = 'paid' or v_has_captured then
      raise exception 'Paid orders require refund workflow before cancellation';
    end if;

    update public.payment_attempts
    set status = 'cancelled',
        failure_reason = coalesce(failure_reason, 'Order cancelled before payment capture.')
    where order_id = v_order.id
      and status in ('created', 'pending', 'authorized');

    -- Canonical lock #3: public.product_variants
    for v_item in
      select product_id, size, qty
      from public.order_items
      where order_id = v_order.id
    loop
      update public.product_variants
      set stock = stock + v_item.qty
      where product_id = v_item.product_id and size = v_item.size;
    end loop;
  end if;

  update public.orders
  set status = p_next_status
  where id = v_order.id;

  insert into public.audit_logs (actor_id, action, resource, details)
  values (
    v_uid,
    'ORDER_STATUS_UPDATED',
    v_order.order_number,
    pg_catalog.jsonb_build_object('previous', v_order.status, 'next', p_next_status)
  );

  return pg_catalog.jsonb_build_object('order_id', v_order.id, 'status', p_next_status);
end;
$$;

-- 5. Atomic Razorpay test payment transition RPC (service_role only; lock order: orders -> payment_attempts)
create or replace function private.transition_razorpay_test_payment(
  p_razorpay_order_id text,
  p_razorpay_payment_id text,
  p_target_status text,
  p_failure_reason text default null,
  p_source text default 'verify',
  p_actor_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id uuid;
  v_order record;
  v_attempt record;
  v_next_order_pay_status text;
begin
  if p_target_status is null or p_target_status not in ('captured', 'failed', 'authorized', 'cancelled') then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Invalid target payment status.');
  end if;

  select order_id into v_order_id
  from public.payment_attempts
  where razorpay_order_id = p_razorpay_order_id;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Payment attempt not found.');
  end if;

  -- Canonical lock #1: public.orders
  select id, order_number, status, payment_status, payment_mode, subtotal, user_id
  into v_order
  from public.orders
  where id = v_order_id
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Associated order not found.');
  end if;

  if v_order.payment_mode <> 'razorpay_test' then
    return pg_catalog.jsonb_build_object('ok', false, 'error', 'Payment transitions are restricted to razorpay_test orders.');
  end if;

  -- Canonical lock #2: public.payment_attempts
  select id, order_id, user_id, razorpay_order_id, razorpay_payment_id, amount_paise, currency, status
  into v_attempt
  from public.payment_attempts
  where razorpay_order_id = p_razorpay_order_id
  for update;

  -- Monotonicity: never downgrade an already captured/paid payment.
  if v_attempt.status = 'captured' or v_order.payment_status = 'paid' then
    return pg_catalog.jsonb_build_object(
      'ok', true,
      'already_captured', true,
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'payment_status', 'paid'
    );
  end if;

  -- Late capture after cancellation/expiry: record attempt + audit for manual review/refund; do NOT mark paid.
  if p_target_status = 'captured' and v_order.status = 'cancelled' then
    update public.payment_attempts
    set status = 'captured',
        razorpay_payment_id = coalesce(p_razorpay_payment_id, razorpay_payment_id),
        failure_reason = 'Late capture after order cancellation; manual refund/review required.',
        verified_at = now()
    where id = v_attempt.id;

    insert into public.audit_logs (actor_id, action, resource, details)
    values (
      coalesce(p_actor_id, v_order.user_id),
      'PAYMENT_CAPTURED_AFTER_CANCELLATION',
      v_order.order_number,
      pg_catalog.jsonb_build_object(
        'mode', 'test',
        'source', p_source,
        'razorpayOrderId', p_razorpay_order_id,
        'razorpayPaymentId', p_razorpay_payment_id
      )
    );

    return pg_catalog.jsonb_build_object(
      'ok', false,
      'late_capture_after_cancellation', true,
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'payment_status', v_order.payment_status,
      'error', 'Order was already cancelled. Payment flagged for manual review/refund.'
    );
  end if;

  if p_target_status = 'captured' then
    update public.payment_attempts
    set status = 'captured',
        razorpay_payment_id = coalesce(p_razorpay_payment_id, razorpay_payment_id),
        failure_reason = null,
        verified_at = now()
    where id = v_attempt.id;

    update public.orders
    set payment_status = 'paid'
    where id = v_order.id
      and status <> 'cancelled'
      and payment_status in ('pending', 'failed');

    insert into public.audit_logs (actor_id, action, resource, details)
    values (
      coalesce(p_actor_id, v_order.user_id),
      'PAYMENT_TEST_CAPTURED',
      v_order.order_number,
      pg_catalog.jsonb_build_object(
        'mode', 'test',
        'source', p_source,
        'razorpayOrderId', p_razorpay_order_id,
        'razorpayPaymentId', p_razorpay_payment_id
      )
    );

    return pg_catalog.jsonb_build_object(
      'ok', true,
      'order_id', v_order.id,
      'order_number', v_order.order_number,
      'payment_status', 'paid'
    );
  end if;

  v_next_order_pay_status := case when p_target_status = 'failed' and v_order.payment_status = 'pending' then 'failed' else v_order.payment_status end;

  update public.payment_attempts
  set status = p_target_status,
      razorpay_payment_id = coalesce(p_razorpay_payment_id, razorpay_payment_id),
      failure_reason = left(coalesce(p_failure_reason, failure_reason), 240)
  where id = v_attempt.id;

  if v_next_order_pay_status <> v_order.payment_status then
    update public.orders
    set payment_status = v_next_order_pay_status
    where id = v_order.id and payment_status = 'pending';
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'order_id', v_order.id,
    'order_number', v_order.order_number,
    'payment_status', v_next_order_pay_status
  );
end;
$$;

revoke all on function private.transition_razorpay_test_payment(text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function private.transition_razorpay_test_payment(text, text, text, text, text, uuid) to service_role;

-- 6. Abandoned unpaid test-order expiry RPC (service_role only; lock order: orders -> payment_attempts -> product_variants)
create or replace function private.expire_abandoned_test_orders(
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_item record;
  v_expired_count integer := 0;
  v_has_captured boolean;
begin
  for v_order in
    select o.id, o.order_number, o.user_id
    from public.orders o
    where o.payment_mode = 'razorpay_test'
      and o.status = 'placed'
      and o.payment_status in ('pending', 'failed')
      and o.expires_at is not null
      and o.expires_at < now()
    order by o.expires_at asc
    limit greatest(1, least(coalesce(p_limit, 50), 200))
    for update of o skip locked
  loop
    select exists(
      select 1 from public.payment_attempts pa
      where pa.order_id = v_order.id and pa.status in ('authorized', 'captured')
      for update
    ) into v_has_captured;

    if v_has_captured then
      continue;
    end if;

    update public.payment_attempts
    set status = 'expired',
        failure_reason = coalesce(failure_reason, 'Unpaid test order expired.')
    where order_id = v_order.id
      and status in ('created', 'pending', 'failed');

    for v_item in
      select product_id, size, qty
      from public.order_items
      where order_id = v_order.id
    loop
      update public.product_variants
      set stock = stock + v_item.qty
      where product_id = v_item.product_id and size = v_item.size;
    end loop;

    update public.orders
    set status = 'cancelled'
    where id = v_order.id and status = 'placed';

    insert into public.audit_logs (actor_id, action, resource, details)
    values (
      v_order.user_id,
      'ORDER_EXPIRED_UNPAID',
      v_order.order_number,
      pg_catalog.jsonb_build_object('payment_mode', 'razorpay_test')
    );

    v_expired_count := v_expired_count + 1;
  end loop;

  return pg_catalog.jsonb_build_object('ok', true, 'expired_count', v_expired_count);
end;
$$;

revoke all on function private.expire_abandoned_test_orders(integer) from public, anon, authenticated;
grant execute on function private.expire_abandoned_test_orders(integer) to service_role;

-- 7. Service-role-only public RPC wrappers (PostgREST does not expose the private schema)
create or replace function public.service_transition_razorpay_test_payment(
  p_razorpay_order_id text,
  p_razorpay_payment_id text default null,
  p_target_status text default null,
  p_failure_reason text default null,
  p_source text default 'webhook',
  p_actor_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if nullif(pg_catalog.btrim(coalesce(p_razorpay_order_id, '')), '') is null then
    raise exception 'p_razorpay_order_id is required';
  end if;
  if p_target_status is null or p_target_status not in ('captured', 'failed', 'authorized', 'cancelled') then
    raise exception 'Invalid p_target_status';
  end if;
  if p_source is null or p_source not in ('verify', 'webhook') then
    raise exception 'Invalid p_source';
  end if;

  return private.transition_razorpay_test_payment(
    p_razorpay_order_id,
    p_razorpay_payment_id,
    p_target_status,
    p_failure_reason,
    p_source,
    p_actor_id
  );
end;
$$;

revoke all on function public.service_transition_razorpay_test_payment(text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.service_transition_razorpay_test_payment(text, text, text, text, text, uuid) to service_role;

create or replace function public.service_expire_abandoned_test_orders(
  p_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
begin
  return private.expire_abandoned_test_orders(v_limit);
end;
$$;

revoke all on function public.service_expire_abandoned_test_orders(integer) from public, anon, authenticated;
grant execute on function public.service_expire_abandoned_test_orders(integer) to service_role;

create or replace function public.service_claim_razorpay_webhook_event(
  p_event_id text,
  p_event_type text,
  p_razorpay_order_id text default null,
  p_razorpay_payment_id text default null,
  p_payload_hash text default '',
  p_lease_seconds integer default 30
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing record;
  v_lease_token uuid := gen_random_uuid();
  v_lease_secs integer := greatest(5, least(coalesce(p_lease_seconds, 30), 300));
  v_locked_until timestamptz := now() + pg_catalog.make_interval(secs => v_lease_secs);
  v_next_attempt integer;
begin
  if nullif(pg_catalog.btrim(coalesce(p_event_id, '')), '') is null then
    raise exception 'p_event_id is required';
  end if;

  insert into public.payment_webhook_events (
    event_id, provider, event_type, razorpay_order_id, razorpay_payment_id,
    payload_hash, status, attempt_count, lease_token, locked_until
  ) values (
    p_event_id, 'razorpay', coalesce(nullif(pg_catalog.btrim(p_event_type), ''), 'unknown'),
    p_razorpay_order_id, p_razorpay_payment_id, coalesce(p_payload_hash, ''),
    'processing', 1, v_lease_token, v_locked_until
  )
  on conflict (event_id) do nothing;

  if found then
    return pg_catalog.jsonb_build_object(
      'outcome', 'claimed',
      'lease_token', v_lease_token,
      'attempt_count', 1
    );
  end if;

  select id, status, attempt_count, locked_until
  into v_existing
  from public.payment_webhook_events
  where event_id = p_event_id
  for update;

  if not found then
    raise exception 'Webhook event row disappeared during claim';
  end if;

  if v_existing.status = 'processed' then
    return pg_catalog.jsonb_build_object('outcome', 'duplicate');
  end if;

  if v_existing.status = 'processing'
     and v_existing.locked_until is not null
     and v_existing.locked_until > now() then
    return pg_catalog.jsonb_build_object('outcome', 'locked');
  end if;

  v_next_attempt := coalesce(v_existing.attempt_count, 0) + 1;

  update public.payment_webhook_events
  set status = 'processing',
      attempt_count = v_next_attempt,
      lease_token = v_lease_token,
      locked_until = v_locked_until,
      last_error = null
  where id = v_existing.id;

  return pg_catalog.jsonb_build_object(
    'outcome', 'claimed',
    'lease_token', v_lease_token,
    'attempt_count', v_next_attempt
  );
end;
$$;

revoke all on function public.service_claim_razorpay_webhook_event(text, text, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.service_claim_razorpay_webhook_event(text, text, text, text, text, integer) to service_role;

COMMIT;

-- Non-destructive recovery & rollback strategy (forward-fix preferred):
-- Prerequisite: Verify Supabase PITR / pg_dump backup before applying Migration 0018.
-- Safe reversible objects (can be dropped or replaced in a forward-fix migration without data loss):
--   1. DROP FUNCTION IF EXISTS public.service_claim_razorpay_webhook_event(text, text, text, text, text, integer);
--   2. DROP FUNCTION IF EXISTS public.service_expire_abandoned_test_orders(integer);
--   3. DROP FUNCTION IF EXISTS public.service_transition_razorpay_test_payment(text, text, text, text, text, uuid);
--   4. DROP FUNCTION IF EXISTS private.expire_abandoned_test_orders(integer);
--   5. DROP FUNCTION IF EXISTS private.transition_razorpay_test_payment(text, text, text, text, text, uuid);
--   6. Restore prior 0016/0011/0012 definitions of place_order_atomic, place_order, and update_order_status
--      (dropping the 10-arg/9-arg signatures first if reverting to 9-arg/8-arg).
-- DO NOT drop public.payment_attempts, public.payment_webhook_events, or orders.payment_mode/expires_at
-- in normal rollback: preserve all payment identifiers, webhook logs, and test/live order classification.
