-- Notas de crédito y de débito de proveedor (etapa 1: base de datos).
--
-- Hasta ahora una nota de proveedor se registraba como una factura más: la nota de crédito (B04/E34)
-- creaba una cuenta por pagar POSITIVA y un asiento de compra, es decir, sumaba deuda en vez de restarla.
--
-- Ahora el documento se clasifica por su NCF al insertarse (`document_kind`):
--   * B04 / E34  -> nota de crédito: no crea cuenta por pagar y genera el asiento inverso de la compra
--                   (débito cuentas por pagar; crédito gasto/inventario e ITBIS adelantado).
--                   Su valor queda como crédito a favor del proveedor y se aplica a cuentas por pagar del
--                   mismo proveedor y moneda con `apply_supplier_credit_note`.
--   * B03 / E33  -> nota de débito: se comporta como una factura (cuenta por pagar y asiento de compra),
--                   con descripción propia.
--   * lo demás   -> factura, como siempre.
-- Los documentos que ya existían quedan como `invoice`: la migración no reescribe historia contable.
--
-- Toda nota exige el NCF que modifica. Si esa factura está registrada para el mismo proveedor, se enlaza
-- en `modified_document_id`. La nota de crédito exige además un proveedor registrado.
--
-- Aplicar una nota de crédito es una fila de `payments` con método `credit_note` y `credit_note_id`: reutiliza
-- el saldo, el estado de la cuenta por pagar, los reportes y la anulación de pagos. No genera asiento propio
-- (la cuenta por pagar ya bajó al registrar la nota), no mueve dinero y no crea evento del 606.
--
-- Anular una nota o una factura con aplicaciones activas queda bloqueado: primero se anulan las aplicaciones.
--
-- Pendiente del contador: validar el asiento de la nota de crédito y el período de IT-1 en que resta.

-- ---------------------------------------------------------------------------
-- 1. Evento contable nuevo
-- ---------------------------------------------------------------------------
alter table public.accounting_posting_rules
  drop constraint accounting_posting_rules_event_type_check;

alter table public.accounting_posting_rules
  add constraint accounting_posting_rules_event_type_check check (
    event_type in (
      'sale_credit', 'sale_cash', 'cost_of_sale', 'purchase_credit',
      'supplier_payment_withholding', 'customer_collection', 'consignment_sale',
      'commission_accrued', 'commission_paid', 'interest_income', 'transfer',
      'credit_note', 'source_reversal',
      'supplier_advance', 'supplier_advance_application',
      'supplier_credit_note'
    )
  );


-- ---------------------------------------------------------------------------
-- 2. Lado contable del evento nuevo y reglas heredadas de la compra a crédito
-- ---------------------------------------------------------------------------
create or replace function public.accounting_posting_side(p_event text, p_role text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select case
    when p_event = 'sale_credit' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'sale_credit' and p_role in ('sales_revenue', 'tax_payable', 'fees_payable') then 'credit'
    when p_event = 'sale_cash' and p_role in ('cash', 'bank') then 'debit'
    when p_event = 'sale_cash' and p_role in ('sales_revenue', 'tax_payable', 'fees_payable') then 'credit'
    when p_event = 'cost_of_sale' and p_role = 'cost_of_sales' then 'debit'
    when p_event = 'cost_of_sale' and p_role = 'inventory' then 'credit'
    when p_event = 'purchase_credit' and p_role = 'inventory' then 'debit'
    when p_event = 'purchase_credit' and p_role = 'tax_receivable' then 'debit'
    when p_event = 'purchase_credit' and p_role = 'accounts_payable' then 'credit'
    when p_event = 'supplier_payment_withholding' and p_role = 'accounts_payable' then 'debit'
    when p_event = 'supplier_payment_withholding' and p_role in ('cash', 'bank', 'withholding_payable') then 'credit'
    when p_event = 'customer_collection' and p_role in ('cash', 'bank', 'tax_receivable') then 'debit'
    when p_event = 'customer_collection' and p_role = 'accounts_receivable' then 'credit'
    when p_event = 'consignment_sale' and p_role in ('accounts_receivable', 'cash', 'bank') then 'debit'
    when p_event = 'consignment_sale' and p_role in ('consignment_payable', 'commission_income', 'tax_payable', 'fees_payable') then 'credit'
    when p_event = 'commission_accrued' and p_role = 'commission_expense' then 'debit'
    when p_event = 'commission_accrued' and p_role = 'commission_payable' then 'credit'
    when p_event = 'commission_paid' and p_role = 'commission_payable' then 'debit'
    when p_event = 'commission_paid' and p_role in ('cash', 'bank') then 'credit'
    when p_event = 'interest_income' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'interest_income' and p_role = 'interest_income' then 'credit'
    when p_event = 'transfer' and p_role = 'bank' then 'debit'
    when p_event = 'transfer' and p_role = 'cash' then 'credit'
    when p_event = 'credit_note' and p_role in ('sales_revenue', 'tax_payable', 'fees_payable') then 'debit'
    when p_event = 'credit_note' and p_role = 'accounts_receivable' then 'credit'
    when p_event = 'supplier_advance' and p_role = 'supplier_advance' then 'debit'
    when p_event = 'supplier_advance' and p_role in ('cash', 'bank') then 'credit'
    when p_event = 'supplier_advance_application' and p_role = 'accounts_payable' then 'debit'
    when p_event = 'supplier_advance_application' and p_role = 'supplier_advance' then 'credit'
    when p_event = 'supplier_credit_note' and p_role = 'accounts_payable' then 'debit'
    when p_event = 'supplier_credit_note' and p_role in ('inventory', 'tax_receivable') then 'credit'
    else null
  end
$function$;

-- Disparador de payments: copia de `enqueue_payment_accounting_event` de 20261204120000; solo agrega el método «credit_note».
create or replace function public.enqueue_payment_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_settlement text;
  v_sale_type text;
  v_exchange_rate numeric;
  v_receivable numeric;
  v_order_id uuid;
  v_invoice_id uuid;
  v_vehicle_id uuid;
  v_customer_id uuid;
begin
  if new.record_status <> 'active' then
    return new;
  end if;
  v_settlement := public.accounting_settlement_role(new.method);

  if new.receivable_id is not null then
    select o.id, o.sale_type::text, o.exchange_rate, o.vehicle_id, coalesce(r.customer_id, o.customer_id)
    into v_order_id, v_sale_type, v_exchange_rate, v_vehicle_id, v_customer_id
    from public.receivables r
    join public.sale_orders o on o.id = r.sale_order_id and o.dealer_id = r.dealer_id
    where r.id = new.receivable_id and r.dealer_id = new.dealer_id;

    select i.id into v_invoice_id
    from public.invoices i
    where i.dealer_id = new.dealer_id and i.order_id = v_order_id
    order by i.created_at desc limit 1;

    v_receivable := new.amount + coalesce(new.itbis_retained, 0);
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'customer_collection', 'payment_collection', new.id, new.date,
      'Cobro de cuenta por cobrar',
      jsonb_build_object(
        v_settlement, new.amount,
        'tax_receivable', new.itbis_retained,
        'accounts_receivable', v_receivable
      ),
      new.currency,
      case when new.currency = 'DOP' then 1 else v_exchange_rate end,
      jsonb_build_object('receivable_id', new.receivable_id, 'method', new.method)
        || public.payment_account_overrides(new.dealer_id, v_settlement, new.bank_account_id, new.cash_box_id),
      v_order_id, v_invoice_id, v_vehicle_id, v_customer_id
    );
    perform public.process_accounting_event(v_event);
  elsif new.sale_order_id is not null and new.payable_id is null then
    select coalesce(o.sale_type::text, 'financed'), o.exchange_rate, o.vehicle_id, o.customer_id
    into v_sale_type, v_exchange_rate, v_vehicle_id, v_customer_id
    from public.sale_orders o
    where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;

    if v_sale_type = 'financed' then
      select i.id into v_invoice_id
      from public.invoices i
      where i.dealer_id = new.dealer_id and i.order_id = new.sale_order_id
      order by i.created_at desc limit 1;

      v_event := public.enqueue_accounting_event(
        new.dealer_id, 'customer_collection', 'payment_collection', new.id, new.date,
        'Cobro de cuota inicial',
        jsonb_build_object(v_settlement, new.amount, 'accounts_receivable', new.amount),
        new.currency,
        case when new.currency = 'DOP' then 1 else v_exchange_rate end,
        jsonb_build_object('sale_order_id', new.sale_order_id, 'method', new.method),
        new.sale_order_id, v_invoice_id, v_vehicle_id, v_customer_id
      );
      perform public.process_accounting_event(v_event);
    end if;
  end if;

  if new.payable_id is not null and new.method = 'credit_note' then
    -- Aplicar una nota de crédito no genera asiento: la cuenta por pagar ya bajó al registrar la nota.
    null;
  elsif new.payable_id is not null and new.method = 'advance' then
    -- Se aplica un anticipo ya entregado al proveedor: no sale dinero, se cancela el anticipo contra la cuenta por pagar.
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'supplier_advance_application', 'payment_supplier', new.id, new.date,
      'Aplicación de anticipo a proveedor',
      jsonb_build_object('accounts_payable', new.amount, 'supplier_advance', new.amount),
      new.currency, coalesce(new.exchange_rate, 1),
      jsonb_build_object('payable_id', new.payable_id, 'advance_id', new.advance_id)
    );
    perform public.process_accounting_event(v_event);
  elsif new.payable_id is not null then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'supplier_payment_withholding', 'payment_supplier', new.id, new.date,
      'Pago a proveedor',
      jsonb_build_object(
        'accounts_payable', new.amount + coalesce(new.itbis_retained, 0),
        v_settlement, new.amount,
        'withholding_payable', coalesce(new.itbis_retained, 0)
      ),
      new.currency, coalesce(new.exchange_rate, 1),
      jsonb_build_object('payable_id', new.payable_id, 'method', new.method)
        || public.payment_account_overrides(new.dealer_id, v_settlement, new.bank_account_id, new.cash_box_id)
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

-- Guardar reglas: copia de `save_accounting_posting_rules` de 20261204120000 con el evento nuevo.
create or replace function public.save_accounting_posting_rules(
  p_dealer_id uuid,
  p_rows jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_dealer uuid;
  v_count integer;
  v_row jsonb;
  v_event text;
  v_role text;
  v_account_id uuid;
begin
  if auth.role() = 'service_role' then
    v_dealer := p_dealer_id;
  else
    if not public.has_role(array['owner', 'admin', 'manager', 'finance']) then
      raise exception 'No tienes permisos para guardar reglas de contabilización.' using errcode = '42501';
    end if;
    v_dealer := public.current_dealer_id();
    if p_dealer_id is distinct from v_dealer then
      raise exception 'Las reglas no pertenecen a tu concesionario.' using errcode = '42501';
    end if;
  end if;

  if v_dealer is null or not exists (
    select 1 from public.dealers where id = v_dealer
  ) then
    raise exception 'Concesionario no encontrado.' using errcode = '22023';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Las reglas deben ser un arreglo.' using errcode = '22023';
  end if;

  v_count := jsonb_array_length(p_rows);
  if v_count = 0 then
    raise exception 'El arreglo de reglas no contiene filas.' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) is distinct from 'object'
      or jsonb_typeof(v_row->'event_type') is distinct from 'string'
      or jsonb_typeof(v_row->'role') is distinct from 'string'
      or jsonb_typeof(v_row->'account_id') is distinct from 'string'
    then
      raise exception 'Cada regla requiere event_type, role y account_id.' using errcode = '22023';
    end if;

    v_event := btrim(v_row->>'event_type');
    if v_event not in (
      'sale_credit',
      'sale_cash',
      'cost_of_sale',
      'purchase_credit',
      'supplier_payment_withholding',
      'customer_collection',
      'consignment_sale',
      'commission_accrued',
      'commission_paid',
      'interest_income',
      'transfer',
      'credit_note',
      'supplier_advance',
      'supplier_advance_application',
      'supplier_credit_note'
    ) then
      raise exception 'Evento contable inválido: %.', v_event using errcode = '22023';
    end if;

    v_role := btrim(v_row->>'role');
    if v_role not in (
      'inventory',
      'accounts_payable',
      'cash',
      'bank',
      'accounts_receivable',
      'sales_revenue',
      'tax_payable',
      'tax_receivable',
      'cost_of_sales',
      'consignment_payable',
      'commission_income',
      'commission_expense',
      'commission_payable',
      'withholding_payable',
      'interest_income',
      'fees_payable',
      'supplier_advance'
    ) then
      raise exception 'Rol contable inválido: %.', v_role using errcode = '22023';
    end if;

    begin
      v_account_id := btrim(v_row->>'account_id')::uuid;
    exception when invalid_text_representation then
      raise exception 'Cuenta contable inválida: %.', v_row->>'account_id' using errcode = '22023';
    end;
  end loop;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    group by btrim(r->>'event_type'), btrim(r->>'role')
    having count(*) > 1
  ) then
    raise exception 'El arreglo contiene combinaciones evento/rol duplicadas.' using errcode = '23505';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    left join public.accounting_accounts a
      on a.id = btrim(r->>'account_id')::uuid
     and a.dealer_id = v_dealer
    where a.id is null
  ) then
    raise exception 'Una regla referencia una cuenta inexistente en el concesionario.' using errcode = '23503';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    join public.accounting_accounts a
      on a.id = btrim(r->>'account_id')::uuid
     and a.dealer_id = v_dealer
    where not a.is_active or not a.is_postable
  ) then
    raise exception 'Una regla usa una cuenta inactiva o no imputable.' using errcode = '23514';
  end if;

  insert into public.accounting_posting_rules (
    dealer_id, event_type, role, account_id, created_by
  )
  select
    v_dealer,
    btrim(r->>'event_type'),
    btrim(r->>'role'),
    btrim(r->>'account_id')::uuid,
    v_actor
  from jsonb_array_elements(p_rows) r
  on conflict (dealer_id, event_type, role)
  do update set account_id = excluded.account_id;

  return v_count;
end;
$function$;

revoke all on function public.save_accounting_posting_rules(uuid, jsonb) from public, anon;
grant execute on function public.save_accounting_posting_rules(uuid, jsonb) to authenticated, service_role;

-- Los dealers que ya configuraron la compra a crédito heredan sus cuentas para la nota de crédito
-- (gasto o inventario, ITBIS adelantado y cuentas por pagar). Pueden cambiarlas en las reglas contables.
insert into public.accounting_posting_rules (dealer_id, event_type, role, account_id)
select r.dealer_id, 'supplier_credit_note', r.role, r.account_id
from public.accounting_posting_rules r
where r.event_type = 'purchase_credit'
  and r.role in ('inventory', 'tax_receivable', 'accounts_payable')
on conflict (dealer_id, event_type, role) do nothing;



-- ---------------------------------------------------------------------------
-- 3. Clasificación del documento y enlace con la factura que modifica
-- ---------------------------------------------------------------------------
alter table public.supplier_tax_documents
  add column document_kind text not null default 'invoice',
  add column modified_document_id uuid;

alter table public.supplier_tax_documents
  add constraint supplier_tax_documents_document_kind_check
    check (document_kind in ('invoice', 'debit_note', 'credit_note')),
  add constraint supplier_tax_documents_modified_document_fkey
    foreign key (modified_document_id, dealer_id)
    references public.supplier_tax_documents (id, dealer_id) on delete restrict;

create index supplier_tax_documents_modified_document_idx
  on public.supplier_tax_documents (modified_document_id)
  where modified_document_id is not null;

-- Se decide al insertar, por el NCF; los documentos anteriores conservan `invoice`.
create or replace function public.classify_supplier_tax_document()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  v_original uuid;
begin
  new.document_kind := case
    when left(new.ncf, 3) in ('B04', 'E34') then 'credit_note'
    when left(new.ncf, 3) in ('B03', 'E33') then 'debit_note'
    else 'invoice'
  end;
  if new.document_kind = 'invoice' then
    return new;
  end if;

  if nullif(btrim(coalesce(new.modified_ncf, '')), '') is null then
    raise exception 'La nota requiere el NCF de la factura que modifica' using errcode = '23514';
  end if;
  if new.document_kind = 'credit_note' then
    if new.supplier_id is null then
      raise exception 'La nota de crédito requiere un proveedor registrado' using errcode = '23514';
    end if;
    if new.purchase_order_id is not null then
      raise exception 'La nota de crédito no se vincula a una orden de compra' using errcode = '23514';
    end if;
    -- No genera cuenta por pagar: su valor es un crédito a favor del proveedor.
    new.payment_mode := null;
    new.due_date := null;
  end if;

  -- La factura afectada es del mismo emisor (mismo documento fiscal) y sigue activa.
  select d.id into v_original
  from public.supplier_tax_documents d
  where d.dealer_id = new.dealer_id
    and d.ncf = new.modified_ncf
    and d.record_status = 'active'
    and coalesce(d.supplier_document_hash, '') = coalesce(new.supplier_document_hash, '')
    and d.id is distinct from new.id
  order by d.created_at
  limit 1;
  new.modified_document_id := v_original;
  return new;
end;
$function$;

revoke all on function public.classify_supplier_tax_document() from public, anon, authenticated;

create trigger supplier_tax_documents_classify
before insert on public.supplier_tax_documents
for each row execute function public.classify_supplier_tax_document();

-- ---------------------------------------------------------------------------
-- 4. La nota de crédito no crea cuenta por pagar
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
  if new.record_status <> 'active' or new.payment_mode is null or new.purchase_order_id is not null
    or new.document_kind = 'credit_note'
  then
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
    new.dealer_id, new.supplier_id,
    case when new.document_kind = 'debit_note' then 'Nota de débito ' else 'Factura ' end || new.ncf,
    v_total, new.currency, 'open', coalesce(new.due_date, new.issue_date), new.id
  );
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 5. Asiento: la nota de crédito revierte la compra; la de débito es una compra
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
  v_credit_note boolean := new.document_kind = 'credit_note';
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
  v_metadata := jsonb_build_object('ncf', new.ncf, 'supplier_id', new.supplier_id, 'document_kind', new.document_kind);
  if new.expense_account_id is not null then
    -- La regla `inventory` del evento se sustituye por la cuenta de gasto elegida.
    v_metadata := v_metadata || jsonb_build_object(
      'account_overrides', jsonb_build_object('inventory', new.expense_account_id)
    );
  end if;
  v_event := public.enqueue_accounting_event(
    new.dealer_id,
    case when v_credit_note then 'supplier_credit_note' else 'purchase_credit' end,
    'supplier_tax_document', new.id, new.issue_date,
    case new.document_kind
      when 'credit_note' then 'Nota de crédito ' || new.ncf
      when 'debit_note' then 'Nota de débito ' || new.ncf
      else 'Compra ' || new.ncf
    end,
    jsonb_build_object('inventory', v_expense, 'tax_receivable', v_tax, 'accounts_payable', v_expense + v_tax),
    new.currency, new.exchange_rate,
    v_metadata
  );
  perform public.process_accounting_event(v_event);
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------
-- 6. Aplicaciones de una nota de crédito: filas de `payments`
-- ---------------------------------------------------------------------------
alter table public.payments
  add column credit_note_id uuid,
  add constraint payments_credit_note_fkey
    foreign key (credit_note_id, dealer_id)
    references public.supplier_tax_documents (id, dealer_id) on delete restrict,
  add constraint payments_credit_note_check check (
    (method = 'credit_note' and credit_note_id is not null and payable_id is not null)
    or (method <> 'credit_note' and credit_note_id is null)
  );

create index payments_credit_note_idx on public.payments (credit_note_id) where credit_note_id is not null;



-- ---------------------------------------------------------------------------
-- 8. Aplicar una nota de crédito a una cuenta por pagar
-- ---------------------------------------------------------------------------
create or replace function public.apply_supplier_credit_note(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_note_id uuid,
  p_payable_id uuid,
  p_amount numeric,
  p_applied_on date,
  p_note text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.payments%rowtype;
  v_note public.supplier_tax_documents%rowtype;
  v_payable public.payables%rowtype;
  v_total numeric(14, 2);
  v_applied numeric(14, 2);
  v_settled numeric(14, 2);
  v_invoice_issue_date date;
  v_invoice_record_status text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may apply supplier credit notes' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_note_id is null
    or p_payable_id is null or p_amount is null or p_amount <= 0 or p_applied_on is null
    or p_amount <> round(p_amount, 2)
  then
    raise exception 'Invalid credit note application details' using errcode = '22023';
  end if;

  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_existing from public.payments p where p.id = p_payment_id;
  if found then
    if v_existing.dealer_id is distinct from p_dealer_id
      or v_existing.credit_note_id is distinct from p_note_id
      or v_existing.payable_id is distinct from p_payable_id
      or v_existing.amount is distinct from p_amount
      or v_existing.date is distinct from p_applied_on
      or v_existing.record_status <> 'active'
    then
      raise exception 'Application idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_payment_id;
  end if;

  select * into v_note
  from public.supplier_tax_documents d
  where d.id = p_note_id and d.dealer_id = p_dealer_id
  for update;
  if not found or v_note.record_status <> 'active' or v_note.document_kind <> 'credit_note' then
    raise exception 'The credit note is not active for this dealer' using errcode = 'P0002';
  end if;

  select * into v_payable
  from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payable.status <> 'open' then
    raise exception 'Payable is not open for this dealer' using errcode = 'P0002';
  end if;
  if v_payable.supplier_id is distinct from v_note.supplier_id then
    raise exception 'La nota de crédito y la cuenta por pagar son de proveedores distintos' using errcode = '23514';
  end if;
  if v_payable.currency <> v_note.currency then
    raise exception 'La nota de crédito y la cuenta por pagar tienen monedas distintas' using errcode = '23514';
  end if;
  if p_applied_on < v_note.issue_date then
    raise exception 'La nota de crédito no se puede aplicar antes de su fecha' using errcode = '23514';
  end if;

  if v_payable.supplier_tax_document_id is not null then
    select d.issue_date, d.record_status
    into v_invoice_issue_date, v_invoice_record_status
    from public.supplier_tax_documents d
    where d.id = v_payable.supplier_tax_document_id and d.dealer_id = p_dealer_id
    for share;
    if not found or v_invoice_record_status is distinct from 'active' then
      raise exception 'The supplier invoice is not active for this dealer' using errcode = 'P0002';
    end if;
    if p_applied_on < v_invoice_issue_date then
      raise exception 'Application date cannot precede the supplier invoice' using errcode = '23514';
    end if;
  end if;

  v_total := coalesce(v_note.amount_goods, 0) + coalesce(v_note.amount_services, 0)
    + coalesce(v_note.itbis_facturado, 0) + coalesce(v_note.isc, 0)
    + coalesce(v_note.other_taxes, 0) + coalesce(v_note.legal_tip, 0);
  select coalesce(sum(p.amount), 0) into v_applied
  from public.payments p
  where p.dealer_id = p_dealer_id and p.credit_note_id = p_note_id and p.record_status = 'active';
  if v_applied + p_amount > v_total + 0.005 then
    raise exception 'La aplicación excede el saldo de la nota de crédito' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount + coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0)), 0)
  into v_settled
  from public.payments p
  left join public.supplier_tax_document_payments e
    on e.payment_id = p.id and e.dealer_id = p.dealer_id and e.record_status = 'active'
  where p.dealer_id = p_dealer_id and p.payable_id = p_payable_id and p.record_status = 'active';
  if v_settled + p_amount > v_payable.amount + 0.005 then
    raise exception 'La aplicación excede el saldo de la cuenta por pagar' using errcode = '23514';
  end if;

  insert into public.payments (
    id, dealer_id, payable_id, amount, currency, method, date, note, created_by, exchange_rate, credit_note_id
  ) values (
    p_payment_id, p_dealer_id, p_payable_id, p_amount, v_payable.currency, 'credit_note', p_applied_on,
    nullif(btrim(coalesce(p_note, '')), ''), p_actor_id,
    case when v_payable.currency = 'USD' then v_note.exchange_rate end, p_note_id
  );

  update public.payables
  set status = case when v_settled + p_amount >= v_payable.amount - 0.005 then 'paid'::public.payable_status else 'open'::public.payable_status end,
      paid_at = case when v_settled + p_amount >= v_payable.amount - 0.005 then p_applied_on::timestamptz else null end
  where id = p_payable_id and dealer_id = p_dealer_id;

  return p_payment_id;
end;
$$;

revoke all on function public.apply_supplier_credit_note(uuid, uuid, uuid, uuid, uuid, numeric, date, text) from public, anon, authenticated;
grant execute on function public.apply_supplier_credit_note(uuid, uuid, uuid, uuid, uuid, numeric, date, text) to service_role;

-- ---------------------------------------------------------------------------
-- 9. Anular un documento: no si tiene aplicaciones o pagos activos
--    (copia de `void_supplier_tax_document` de 20261202143000; agrega las guardas de aplicaciones)
-- ---------------------------------------------------------------------------
create or replace function public.void_supplier_tax_document(
  p_id uuid, p_dealer_id uuid, p_actor_id uuid, p_reason text
)
returns void language plpgsql security definer set search_path = '' as $function$
declare
  v_doc public.supplier_tax_documents%rowtype;
  v_event uuid;
  v_locked_payable_id uuid;
  v_current_payable_id uuid;
begin
  if length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Indica una razón de anulación de al menos 5 caracteres.' using errcode = '22023';
  end if;
  select p.id into v_locked_payable_id
  from public.payables p
  where p.supplier_tax_document_id = p_id and p.dealer_id = p_dealer_id for update;
  select * into v_doc from public.supplier_tax_documents
  where id = p_id and dealer_id = p_dealer_id for update;
  if not found or v_doc.record_status <> 'active' then
    raise exception 'Factura fiscal no encontrada o ya anulada.' using errcode = 'P0002';
  end if;
  select p.id into v_current_payable_id
  from public.payables p
  where p.supplier_tax_document_id = p_id and p.dealer_id = p_dealer_id;
  if v_locked_payable_id is distinct from v_current_payable_id then
    raise exception 'Supplier payable changed while voiding; retry the transaction'
      using errcode = '40001';
  end if;
  if exists (select 1 from public.supplier_tax_document_payments p
    where p.document_id = p_id and p.dealer_id = p_dealer_id and p.record_status = 'active') then
    raise exception 'No se puede anular el documento porque tiene pagos activos.' using errcode = '23514';
  end if;
  -- Una nota de crédito con aplicaciones o una factura con pagos o aplicaciones (anticipo, nota) no se anula.
  if exists (select 1 from public.payments p
    where p.dealer_id = p_dealer_id and p.record_status = 'active' and p.credit_note_id = p_id) then
    raise exception 'No se puede anular la nota de crédito porque tiene aplicaciones activas.' using errcode = '23514';
  end if;
  if exists (select 1 from public.payments p
    join public.payables b on b.id = p.payable_id and b.dealer_id = p.dealer_id
    where p.dealer_id = p_dealer_id and p.record_status = 'active'
      and b.supplier_tax_document_id = p_id) then
    raise exception 'No se puede anular el documento porque tiene pagos o aplicaciones activos.' using errcode = '23514';
  end if;
  update public.supplier_tax_documents
  set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = p_id and dealer_id = p_dealer_id and record_status = 'active';
  v_event := public.enqueue_accounting_event(
    v_doc.dealer_id, 'source_reversal', 'supplier_tax_document', p_id, now()::date,
    'Anulación: supplier_tax_document', '{}', v_doc.currency, v_doc.exchange_rate, '{}'
  );
  perform public.process_accounting_event(v_event);
end;
$function$;
revoke all on function public.void_supplier_tax_document(uuid,uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.void_supplier_tax_document(uuid,uuid,uuid,text) to service_role;
