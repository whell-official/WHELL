create or replace function private.place_order_atomic(
  p_order_number text,
  p_user_id uuid,
  p_customer_name text,
  p_customer_email text,
  p_customer_phone text,
  p_shipping_address jsonb,
  p_items jsonb,
  p_is_demo boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_order_id uuid;
  v_item jsonb;
  v_product record;
  v_variant record;
  v_qty integer;
  v_subtotal integer := 0;
begin
  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'Order must contain at least one item';
  end if;

  insert into public.orders (
    order_number, user_id, customer_name, customer_email, customer_phone,
    shipping_address, subtotal, status, payment_status, is_demo
  ) values (
    p_order_number, p_user_id, p_customer_name, p_customer_email, coalesce(p_customer_phone, ''),
    coalesce(p_shipping_address, '{}'::jsonb), 0, 'placed', case when p_is_demo then 'demo' else 'pending' end, p_is_demo
  )
  returning id into v_order_id;

  for v_item in select * from jsonb_array_elements(p_items)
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
  return v_order_id;
end;
$$;
