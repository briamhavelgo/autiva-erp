-- Reparar los asientos «invoice_cost» ya contabilizados con la base multiplicada por la tasa.
--
-- Qué pasó: hasta la #247, el costo de venta (cost_amount, siempre en DOP) se publicaba con la
-- moneda y la tasa de la venta. Una venta en DOP con tasa 60.5 guardada en la orden dejaba
-- base_debit/base_credit = costo × 60.5 (ejemplo: 919,600.00 en DOP con base 55,635,800.00).
-- Débito y crédito quedaban inflados por igual, así que el asiento cuadraba y el balance de
-- comprobación no lo delataba, pero el costo de venta, la utilidad y el inventario salían mal.
-- La #247 corrige los asientos nuevos; esta migración corrige los viejos.
--
-- Cómo se repara: los asientos contabilizados son inmutables, así que no se editan. Para cada
-- asiento afectado se hace lo mismo que al anular una factura: se reversa el original y se
-- contabiliza uno nuevo con el mismo origen (invoice_cost + factura) y el importe correcto, con
-- base = importe en DOP y sin tasa. El nuevo reemplaza al original, así que anular la factura
-- después reversa el asiento correcto.
--
-- Fecha: el reverso y el asiento nuevo llevan la fecha de hoy, porque un período cerrado no se
-- reabre. Los períodos ya cerrados conservan el error; el efecto neto se corrige en el período
-- abierto.
--
-- Qué NO toca: asientos ya reversados (se anulan entre sí), asientos cuya base sea menor que el
-- importe (no es este error), dealers sin perfil contable activo ni sin período abierto hoy
-- (se avisa con NOTICE y se vuelve a intentar al llamar de nuevo la función).
--
-- Es idempotente: tras repararse, el asiento original queda «reversed» y el nuevo ya no tiene
-- exceso, así que una segunda llamada no hace nada.
--
-- Para no reparar al migrar, borra la llamada del final y llama la función en un paso aparte,
-- por dealer: select public.repair_invoice_cost_base('<dealer_id>');

create or replace function public.repair_invoice_cost_base(p_dealer_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry public.journal_entries%rowtype;
  v_reversal_id uuid;
  v_new_id uuid;
  v_date date := current_date;
  v_count integer := 0;
begin
  for v_entry in
    select e.*
    from public.journal_entries e
    where e.source_type = 'invoice_cost'
      and e.reversal_of is null
      and e.status = 'posted'
      and (p_dealer_id is null or e.dealer_id = p_dealer_id)
      and exists (
        select 1 from public.journal_lines l
        where l.dealer_id = e.dealer_id and l.entry_id = e.id
          and (l.base_debit > l.debit or l.base_credit > l.credit)
      )
      and not exists (
        select 1 from public.journal_lines l
        where l.dealer_id = e.dealer_id and l.entry_id = e.id
          and (l.base_debit < l.debit or l.base_credit < l.credit)
      )
    order by e.dealer_id, e.entry_no
    for update of e
  loop
    if not public.has_active_accounting_profile(v_entry.dealer_id) then
      raise notice 'Asiento % omitido: el dealer no tiene perfil contable activo.', v_entry.entry_no;
      continue;
    end if;
    if not exists (
      select 1 from public.accounting_periods p
      where p.dealer_id = v_entry.dealer_id and p.status = 'open'
        and p.starts_on <= v_date and p.ends_on >= v_date
    ) then
      raise notice 'Asiento % omitido: no hay un período abierto para %.', v_entry.entry_no, v_date;
      continue;
    end if;

    -- 1) Reverso del asiento con la base inflada (mismo patrón que reverse_journal_entry).
    insert into public.journal_entries (
      dealer_id, entry_date, description, reason, source_type, source_id,
      reversal_of, sale_order_id, invoice_id, vehicle_id, customer_id
    ) values (
      v_entry.dealer_id, v_date, 'Reverso: ' || v_entry.description,
      'Corrección: la base del costo de venta estaba multiplicada por la tasa',
      v_entry.source_type, v_entry.source_id, v_entry.id,
      v_entry.sale_order_id, v_entry.invoice_id, v_entry.vehicle_id, v_entry.customer_id
    ) returning id into v_reversal_id;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency,
      base_debit, base_credit, exchange_rate, memo
    )
    select
      dealer_id, v_reversal_id, account_id, credit, debit, currency,
      base_credit, base_debit, exchange_rate, memo
    from public.journal_lines
    where dealer_id = v_entry.dealer_id and entry_id = v_entry.id;

    update public.journal_entries
    set status = 'posted', posted_at = now()
    where id = v_reversal_id;

    update public.journal_entries
    set status = 'reversed'
    where id = v_entry.id;

    -- 2) Asiento nuevo con el mismo origen: el costo está en DOP, así que base = importe.
    insert into public.journal_entries (
      dealer_id, entry_date, description, reason, source_type, source_id,
      sale_order_id, invoice_id, vehicle_id, customer_id
    ) values (
      v_entry.dealer_id, v_date, v_entry.description,
      'Corrección: la base del costo de venta estaba multiplicada por la tasa',
      v_entry.source_type, v_entry.source_id,
      v_entry.sale_order_id, v_entry.invoice_id, v_entry.vehicle_id, v_entry.customer_id
    ) returning id into v_new_id;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency,
      base_debit, base_credit, exchange_rate, memo
    )
    select
      dealer_id, v_new_id, account_id, debit, credit, 'DOP',
      debit, credit, null, memo
    from public.journal_lines
    where dealer_id = v_entry.dealer_id and entry_id = v_entry.id;

    update public.journal_entries
    set status = 'posted', posted_at = now()
    where id = v_new_id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

revoke all on function public.repair_invoice_cost_base(uuid) from public, anon, authenticated;
grant execute on function public.repair_invoice_cost_base(uuid) to service_role;

select public.repair_invoice_cost_base();
