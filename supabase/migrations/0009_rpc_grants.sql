do $$
begin
  revoke all on function private.place_order_atomic(text, uuid, text, text, text, jsonb, jsonb, text, boolean) from public, anon, authenticated;
  revoke all on function public.place_order(text, text, text, text, jsonb, jsonb, text, boolean) from public, anon;
  grant execute on function public.place_order(text, text, text, text, jsonb, jsonb, text, boolean) to authenticated;
  revoke all on function public.update_order_status(uuid, text) from public, anon;
  grant execute on function public.update_order_status(uuid, text) to authenticated;
end;
$$;
