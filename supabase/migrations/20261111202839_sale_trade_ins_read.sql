-- Lectura del vínculo de permuta para usuarios autenticados del mismo dealer.
-- La escritura sigue pasando únicamente por register_sale_trade_in.
grant select on public.sale_trade_ins to authenticated;

create policy sale_trade_ins_select on public.sale_trade_ins
  for select to authenticated
  using (dealer_id = public.current_dealer_id() or public.is_superadmin());
