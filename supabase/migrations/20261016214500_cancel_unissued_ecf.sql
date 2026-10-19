-- =====================================================================
-- 20261016214500_cancel_unissued_ecf.sql — Anulación web de e-CF no emitidos.
--
-- Antes este flujo bloqueaba cualquier NCF serie E. Un e-CF que nunca llegó
-- a la DGII (sin trackId, sin XML firmado transmitido ni RFCE) no dejó
-- ningún rastro fiscal, así que puede anularse localmente como cualquier
-- NCF tradicional. Todo lo demás (transmitido, respondido o con notas
-- E33/E34 pendientes) sigue bloqueado: esos comprobantes se anulan con los
-- servicios de anulación e-CF de la DGII o mediante nota E33/E34.
-- El resto de la función es idéntica a su versión original (migración 36):
-- no cambia la semántica de cobros, orden ni vehículo.
-- =====================================================================

create or replace function public.cancel_invoice_transaction(
  p_dealer_id uuid,
  p_invoice_id uuid,
  p_actor uuid,
  p_cancellation_type smallint,
  p_notes text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice record;
  v_cobros integer;
  v_vehicle_id uuid;
begin
  if p_cancellation_type is null or p_cancellation_type not between 1 and 10 then
    raise exception 'Tipo de anulación inválido' using errcode = 'check_violation';
  end if;

  select id, ncf, order_id, status into v_invoice
  from public.invoices
  where id = p_invoice_id and dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Factura no encontrada' using errcode = 'no_data_found';
  end if;
  if v_invoice.status = 'cancelled' then
    raise exception 'La factura ya está anulada' using errcode = 'check_violation';
  end if;
  if left(v_invoice.ncf, 1) = 'E' then
    if exists (
      select 1 from public.ecf_transmissions t
      where t.invoice_id = v_invoice.id and t.dealer_id = p_dealer_id
        and (t.track_id is not null
             or t.status in ('sent', 'unknown', 'accepted', 'accepted_conditional', 'rejected'))
    ) or exists (
      select 1 from public.ecf_rfce_transmissions r
      where r.invoice_id = v_invoice.id and r.dealer_id = p_dealer_id
        and r.status in ('sent', 'unknown', 'accepted', 'accepted_conditional', 'rejected')
    ) or exists (
      select 1 from public.ecf_adjustments a
      where a.original_invoice_id = v_invoice.id and a.dealer_id = p_dealer_id
        and a.status <> 'cancelled'
    ) then
      raise exception 'Los comprobantes electrónicos (e-CF) transmitidos se anulan con el servicio de anulación de la DGII o con notas E33/E34; usa vía soporte e-CF'
        using errcode = 'check_violation';
    end if;
  end if;

  select count(*) into v_cobros
  from public.amortizations a
  join public.receivables r on r.id = a.receivable_id
  where r.dealer_id = p_dealer_id
    and r.sale_order_id = v_invoice.order_id
    and (a.paid_amount > 0 or a.status = 'paid');
  if coalesce(v_cobros, 0) > 0 then
    raise exception 'La venta tiene cobros registrados; emite una nota de crédito en vez de anular' using errcode = 'check_violation';
  end if;

  update public.invoices
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = p_actor,
      cancellation_type = p_cancellation_type,
      cancellation_notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_invoice_id;

  if v_invoice.order_id is not null then
    select vehicle_id into v_vehicle_id
    from public.sale_orders
    where id = v_invoice.order_id and dealer_id = p_dealer_id;

    update public.receivables
    set status = 'cancelled'
    where dealer_id = p_dealer_id and sale_order_id = v_invoice.order_id and status <> 'cancelled';

    update public.sale_orders
    set status = 'cancelled'
    where id = v_invoice.order_id and dealer_id = p_dealer_id and status <> 'cancelled';

    if v_vehicle_id is not null then
      update public.vehicles
      set status = 'available'
      where id = v_vehicle_id and dealer_id = p_dealer_id and status = 'sold';
    end if;
  end if;

  return v_invoice.ncf;
end;
$$;

revoke all on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text) from public, anon, authenticated;
grant execute on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text) to service_role;
