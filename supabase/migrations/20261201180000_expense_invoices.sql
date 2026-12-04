-- Facturas de gasto (parte 1): el comprobante del 606 pasa a ser también una cuenta por pagar
-- y un asiento con la cuenta de gasto elegida.
--
-- Antes:
--   * La factura 606 no creaba la cuenta por pagar; se unían recién al pagar, si coincidían
--     proveedor y moneda.
--   * El asiento mandaba todo a «Inventario» y dejaba fuera el ITBIS llevado al costo, el ISC,
--     los otros impuestos y la propina, así que cuentas por pagar quedaba por debajo del total
--     de la factura.
--
-- Ahora:
--   1. `supplier_tax_documents` guarda la cuenta de gasto, el vencimiento y cómo se paga.
--   2. Al insertar una factura con `payment_mode`, el mismo INSERT crea la cuenta por pagar
--      enlazada (`payables.supplier_tax_document_id`), por el total. Va en un disparador y no en
--      una RPC aparte para que sea atómico con cualquier camino que inserte la factura.
--   3. El asiento usa la cuenta de gasto elegida y el total de la factura:
--        gasto (bienes + servicios + ITBIS al costo + ISC + otros impuestos + propina)
--        ITBIS adelantado (ITBIS facturado - ITBIS al costo)
--        contra cuentas por pagar (total).
--      El motor acepta una cuenta por documento (`metadata.account_overrides`); sin ella usa la
--      regla del dealer, como siempre.
--   4. Anular la factura cancela su cuenta por pagar.
--
-- Pendiente del contador: validar el tratamiento de ITBIS al costo, ISC, otros impuestos y propina.

-- ---------------------------------------------------------------------------
-- 1. Datos nuevos de la factura y enlace con la cuenta por pagar
-- ---------------------------------------------------------------------------
alter table public.supplier_tax_documents
  add column if not exists expense_account_id uuid,
  add column if not exists due_date date,
  add column if not exists payment_mode text;

alter table public.supplier_tax_documents
  add constraint supplier_tax_documents_expense_account_fkey
    foreign key (dealer_id, expense_account_id)
    references public.accounting_accounts (dealer_id, id) on delete restrict,
  add constraint supplier_tax_documents_payment_mode_check
    check (payment_mode is null or payment_mode in ('credit', 'cash')),
  add constraint supplier_tax_documents_due_date_check
    check (due_date is null or due_date >= issue_date);

alter table public.payables
  add column if not exists supplier_tax_document_id uuid;

alter table public.payables
  add constraint payables_supplier_tax_document_fkey
    foreign key (supplier_tax_document_id, dealer_id)
    references public.supplier_tax_documents (id, dealer_id) on delete restrict;

create unique index if not exists payables_supplier_tax_document_idx
  on public.payables (supplier_tax_document_id)
  where supplier_tax_document_id is not null;

-- ---------------------------------------------------------------------------
-- 2. La factura con forma de pago crea su cuenta por pagar en el mismo INSERT
-- ---------------------------------------------------------------------------
create or replace function public.create_payable_for_supplier_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_total numeric(14, 2);
begin
  if new.record_status <> 'active' or new.payment_mode is null or new.purchase_order_id is not null then
    return new;
  end if;
  v_total := coalesce(new.amount_goods, 0) + coalesce(new.amount_services, 0)
    + coalesce(new.itbis_facturado, 0) + coalesce(new.isc, 0)
    + coalesce(new.other_taxes, 0) + coalesce(new.legal_tip, 0);
  if v_total <= 0 then
    return new;
  end if;
  insert into public.payables (
    dealer_id, supplier_id, description, amount, currency, status, due_date, supplier_tax_document_id
  ) values (
    new.dealer_id, new.supplier_id, 'Factura ' || new.ncf, v_total, new.currency, 'open',
    coalesce(new.due_date, new.issue_date), new.id
  );
  return new;
end;
$function$;

revoke all on function public.create_payable_for_supplier_document() from public, anon, authenticated;

drop trigger if exists supplier_tax_documents_create_payable on public.supplier_tax_documents;
create trigger supplier_tax_documents_create_payable
after insert on public.supplier_tax_documents
for each row execute function public.create_payable_for_supplier_document();

-- Anular la factura cancela su cuenta por pagar (la acción ya bloquea anular una factura con pagos activos).
create or replace function public.cancel_payable_for_voided_supplier_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.record_status = 'active' and new.record_status = 'voided' then
    update public.payables
    set status = 'cancelled'
    where supplier_tax_document_id = new.id and dealer_id = new.dealer_id and status = 'open';
  end if;
  return new;
end;
$function$;

revoke all on function public.cancel_payable_for_voided_supplier_document() from public, anon, authenticated;

drop trigger if exists supplier_tax_documents_cancel_payable on public.supplier_tax_documents;
create trigger supplier_tax_documents_cancel_payable
after update of record_status on public.supplier_tax_documents
for each row execute function public.cancel_payable_for_voided_supplier_document();

-- ---------------------------------------------------------------------------
-- 3. Motor contable: una cuenta por documento (`metadata.account_overrides`)
--    Copia de `post_accounting_event` de 20261118150100; solo cambia la consulta de reglas.
-- ---------------------------------------------------------------------------
create or replace function public.post_accounting_event(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_event_type text,
  p_source_type text,
  p_source_id uuid,
  p_entry_date date,
  p_description text,
  p_amounts jsonb,
  p_currency public.currency,
  p_exchange_rate numeric default null,
  p_metadata jsonb default '{}'::jsonb,
  p_sale_order_id uuid default null,
  p_invoice_id uuid default null,
  p_vehicle_id uuid default null,
  p_customer_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry_id uuid;
  v_existing uuid;
  v_rule_count integer;
  v_rule record;
  v_amount numeric;
  v_rate numeric := coalesce(p_exchange_rate, 1);
  v_lines integer := 0;
  v_debit numeric := 0;
  v_credit numeric := 0;
  v_base_debit numeric := 0;
  v_base_credit numeric := 0;
  v_optional boolean;
  v_has_settlement boolean := false;
begin
  if p_dealer_id is null or p_source_id is null or p_source_type is null or btrim(p_source_type) = '' then
    raise exception 'Evento contable incompleto.' using errcode = '22023';
  end if;
  if p_entry_date is null or p_currency is null or p_currency not in ('DOP', 'USD') then
    raise exception 'Fecha o moneda contable inválida.' using errcode = '22023';
  end if;
  if p_currency = 'USD' and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'La tasa de cambio USD debe ser mayor que cero.' using errcode = '22023';
  end if;
  if p_amounts is null or jsonb_typeof(p_amounts) is distinct from 'object' then
    raise exception 'Los importes contables deben ser un objeto.' using errcode = '22023';
  end if;

  select id into v_existing
  from public.journal_entries
  where dealer_id = p_dealer_id
    and source_type = p_source_type
    and source_id = p_source_id
    and reversal_of is null;
  if v_existing is not null then
    return v_existing;
  end if;

  select count(*) into v_rule_count
  from public.accounting_posting_rules
  where dealer_id = p_dealer_id and event_type = p_event_type;
  if v_rule_count = 0 then
    raise exception 'No hay reglas contables para el evento %.', p_event_type using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by,
    sale_order_id, invoice_id, vehicle_id, customer_id
  ) values (
    p_dealer_id, p_entry_date, btrim(p_description), p_source_type, p_source_id, p_actor_id,
    p_sale_order_id, p_invoice_id, p_vehicle_id, p_customer_id
  ) returning id into v_entry_id;

  for v_rule in
    select r.role, coalesce(o.account_id, r.account_id) as account_id, r.side
    from public.accounting_posting_rules r
    left join (
      select e.key as role, e.value::uuid as account_id
      from jsonb_each_text(coalesce(p_metadata->'account_overrides', '{}'::jsonb)) e
    ) o on o.role = r.role
    where r.dealer_id = p_dealer_id and r.event_type = p_event_type
    order by r.role
  loop
    v_amount := nullif(btrim(p_amounts->>v_rule.role), '')::numeric;
    v_optional := v_rule.role in (
      'tax_payable', 'tax_receivable', 'fees_payable',
      'withholding_payable', 'cash', 'bank'
    ) or (p_event_type = 'consignment_sale' and v_rule.role = 'accounts_receivable');

    if v_amount is null or v_amount = 0 then
      if v_optional then
        continue;
      end if;
      raise exception 'Falta el importe del rol % para el evento %.', v_rule.role, p_event_type using errcode = '23514';
    end if;
    if v_amount < 0 then
      raise exception 'El importe de % no puede ser negativo.', v_rule.role using errcode = '23514';
    end if;

    if v_rule.role in ('cash', 'bank') then
      v_has_settlement := true;
    end if;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency,
      base_debit, base_credit, exchange_rate, memo
    ) values (
      p_dealer_id, v_entry_id, v_rule.account_id,
      case when v_rule.side = 'debit' then v_amount else 0 end,
      case when v_rule.side = 'credit' then v_amount else 0 end,
      p_currency,
      case when v_rule.side = 'debit' then round(v_amount * v_rate, 2) else 0 end,
      case when v_rule.side = 'credit' then round(v_amount * v_rate, 2) else 0 end,
      case when p_currency = 'USD' then p_exchange_rate else null end,
      p_description
    );
    v_lines := v_lines + 1;
    if v_rule.side = 'debit' then
      v_debit := v_debit + v_amount;
      v_base_debit := v_base_debit + round(v_amount * v_rate, 2);
    else
      v_credit := v_credit + v_amount;
      v_base_credit := v_base_credit + round(v_amount * v_rate, 2);
    end if;
  end loop;

  if p_event_type in ('sale_cash', 'customer_collection', 'supplier_payment_withholding', 'commission_paid')
    and not v_has_settlement
  then
    raise exception 'Falta la cuenta de caja o banco para el evento %.', p_event_type using errcode = '23514';
  end if;

  -- Si hay cargos adicionales en el payload pero el dealer no configuró regla fees_payable, fallar explícitamente
  if coalesce(nullif(btrim(p_amounts->>'fees_payable'), '')::numeric, 0) > 0
    and not exists (
      select 1 from public.accounting_posting_rules r
      where r.dealer_id = p_dealer_id and r.event_type = p_event_type and r.role = 'fees_payable'
    )
  then
    raise exception 'Falta la regla contable fees_payable para el evento %.', p_event_type using errcode = '23514';
  end if;

  if v_lines < 2 or round(v_debit, 2) <> round(v_credit, 2) or round(v_base_debit, 2) <> round(v_base_credit, 2) then
    raise exception 'El evento % no produce un asiento balanceado.', p_event_type using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.journal_lines l
    join public.accounting_accounts a
      on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.entry_id = v_entry_id and l.dealer_id = p_dealer_id
      and (not a.is_active or not a.is_postable)
  ) then
    raise exception 'El evento usa una cuenta inactiva o no imputable.' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = p_dealer_id and p.status = 'open'
      and p.starts_on <= p_entry_date and p.ends_on >= p_entry_date
  ) then
    raise exception 'No hay un período abierto para la fecha del evento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = p_actor_id
  where id = v_entry_id;
  return v_entry_id;
end;
$function$;

revoke all on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb, uuid, uuid, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 4. Evento de la factura: cuenta de gasto elegida y total completo
-- ---------------------------------------------------------------------------
create or replace function public.enqueue_supplier_document_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_expense numeric;
  v_tax numeric;
  v_metadata jsonb;
begin
  if new.record_status <> 'active' or new.purchase_order_id is not null then
    return new;
  end if;
  -- El gasto incluye lo que no es ITBIS adelantado: ITBIS llevado al costo, ISC, otros impuestos y propina.
  v_expense := coalesce(new.amount_goods, 0) + coalesce(new.amount_services, 0)
    + coalesce(new.itbis_to_cost, 0) + coalesce(new.isc, 0)
    + coalesce(new.other_taxes, 0) + coalesce(new.legal_tip, 0);
  v_tax := greatest(coalesce(new.itbis_facturado, 0) - coalesce(new.itbis_to_cost, 0), 0);
  if v_expense + v_tax <= 0 then
    return new;
  end if;
  v_metadata := jsonb_build_object('ncf', new.ncf, 'supplier_id', new.supplier_id);
  if new.expense_account_id is not null then
    -- La regla `inventory` del evento se sustituye por la cuenta de gasto elegida.
    v_metadata := v_metadata || jsonb_build_object(
      'account_overrides', jsonb_build_object('inventory', new.expense_account_id)
    );
  end if;
  v_event := public.enqueue_accounting_event(
    new.dealer_id, 'purchase_credit', 'supplier_tax_document', new.id, new.issue_date,
    'Compra ' || new.ncf,
    jsonb_build_object('inventory', v_expense, 'tax_receivable', v_tax, 'accounts_payable', v_expense + v_tax),
    new.currency, new.exchange_rate,
    v_metadata
  );
  perform public.process_accounting_event(v_event);
  return new;
end;
$function$;
