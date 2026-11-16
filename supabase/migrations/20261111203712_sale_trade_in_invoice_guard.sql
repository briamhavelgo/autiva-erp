-- Fail closed: la permuta debe registrarse antes de facturar y la factura no
-- puede emitirse mientras el valor de la permuta no esté aplicado.
create function public.guard_trade_in_invoiced_sale() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (
    select 1 from public.invoices i
    where i.dealer_id = new.dealer_id and i.order_id = new.sale_order_id
  ) then
    raise exception 'La venta ya tiene factura; la permuta debe registrarse antes de facturar.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger sale_trade_ins_not_invoiced
before insert on public.sale_trade_ins
for each row execute function public.guard_trade_in_invoiced_sale();

create function public.guard_invoice_with_trade_in() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.order_id is not null and exists (
    select 1 from public.sale_trade_ins t
    where t.dealer_id = new.dealer_id and t.sale_order_id = new.order_id
  ) then
    raise exception 'La venta tiene una permuta registrada; aplica su valor antes de facturar.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger invoices_trade_in_guard
before insert on public.invoices
for each row execute function public.guard_invoice_with_trade_in();

revoke all on function public.guard_trade_in_invoiced_sale() from public, anon, authenticated;
revoke all on function public.guard_invoice_with_trade_in() from public, anon, authenticated;
