-- Migration 0016: Fix invalid pg_catalog.coalesce(...) calls in private.place_order_atomic
-- Forward-only correction for Migration 0010 (COALESCE is a SQL keyword, not a pg_catalog function).
-- Preserves exact signature, SECURITY DEFINER, SET search_path = '', owner, grants, and checkout logic.

BEGIN;

create or replace function private.place_order_atomic(
  p_order_number text,
  p_user_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_shipping_address jsonb,
  p_items jsonb,
  p_idempotency_key text default null,
  p_is_demo boolean default true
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
begin
  if p_user_id is null then
    raise exception 'Authentication required';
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
      shipping_address, subtotal, status, payment_status, is_demo, idempotency_key
    ) values (
      p_order_number, p_user_id, p_customer_name, p_customer_email, coalesce(p_customer_phone, ''),
      coalesce(p_shipping_address, '{}'::jsonb), 0, 'placed',
      case when p_is_demo then 'demo' else 'pending' end,
      p_is_demo, v_key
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
    'duplicate', false
  );
end;
$$;

COMMIT;
