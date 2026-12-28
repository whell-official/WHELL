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
begin
  if v_uid is null or not private.has_staff_or_admin_role() then
    raise exception 'Forbidden';
  end if;

  if p_next_status not in ('placed', 'packed', 'shipped', 'delivered', 'cancelled') then
    raise exception 'Invalid order status';
  end if;

  select id, order_number, status into v_order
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
