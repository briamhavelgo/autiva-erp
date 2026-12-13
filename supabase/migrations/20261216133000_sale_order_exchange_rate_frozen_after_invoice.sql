-- D3 · Tasa de cambio: la tasa de una orden facturada no cambia.
--
-- La factura copia la tasa, su fecha y su fuente de la orden al emitirse (20261216130000). Para que la orden
-- no pueda contradecir a su factura, este trigger rechaza cualquier cambio de exchange_rate,
-- exchange_rate_date o exchange_rate_source mientras la orden esté facturada. Aplica a todos los roles
-- (usuarios por PostgREST, rol de servicio y Server Actions), no solo a la interfaz.
--
-- Qué es "facturada":
--   * la orden tiene al menos una factura que no está anulada (invoices.status distinto de 'cancelled';
--     'cancelled' es el único estado de anulación de invoices), o
--   * la orden está en estado 'invoiced' o 'delivered' (la guarda de integridad de vehículos ya impide ese
--     estado sin una factura persistida; se revisa también por si una factura se perdiera).
-- Anulación: cancel_invoice_transaction marca la factura como 'cancelled' y cancela la orden. Mientras todas
-- las facturas de la orden estén anuladas la orden deja de contar como facturada y, si se reabre como
-- borrador, su tasa puede corregirse; la nueva factura copiará la tasa vigente en ese momento. La factura
-- anulada conserva la tasa con la que se emitió (trigger invoices_exchange_rate_immutable).
--
-- Solo se evalúa cuando el UPDATE nombra alguna de las tres columnas y su valor realmente cambia; los demás
-- UPDATE de la orden (estado, financiamiento, cargos) no se ven afectados, incluida la emisión.

create or replace function public.guard_sale_order_exchange_rate_frozen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.exchange_rate is not distinct from old.exchange_rate
     and new.exchange_rate_date is not distinct from old.exchange_rate_date
     and new.exchange_rate_source is not distinct from old.exchange_rate_source then
    return new;
  end if;

  if old.status::text in ('invoiced', 'delivered')
     or exists (
       select 1
       from public.invoices i
       where i.order_id = old.id
         and i.dealer_id = old.dealer_id
         and i.status is distinct from 'cancelled'
     ) then
    raise exception 'La tasa de cambio de una orden facturada no se puede modificar. Anula la factura para corregirla.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function public.guard_sale_order_exchange_rate_frozen() from public, anon, authenticated;

drop trigger if exists sale_orders_exchange_rate_frozen on public.sale_orders;
create trigger sale_orders_exchange_rate_frozen
  before update of exchange_rate, exchange_rate_date, exchange_rate_source on public.sale_orders
  for each row execute function public.guard_sale_order_exchange_rate_frozen();
