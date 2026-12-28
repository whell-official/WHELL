create or replace function public.place_order(
  p_order_number text,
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
set search_path = public, auth, pg_temp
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
    p_is_demo
  );
end;
$$;
