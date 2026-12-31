alter table public.supplier_tax_documents
  add column invoice_itbis_retained numeric(14,2) not null default 0,
  add column invoice_isr_retained numeric(14,2) not null default 0,
  add column invoice_isr_retention_type smallint,
  add constraint supplier_invoice_withholding_valid check (
    invoice_itbis_retained between 0 and itbis_facturado
    and invoice_isr_retained between 0 and (amount_goods + amount_services)
    and ((invoice_isr_retained = 0 and invoice_isr_retention_type is null)
      or (invoice_isr_retained > 0 and invoice_isr_retention_type is not null and invoice_isr_retention_type between 1 and 9))
    and (invoice_itbis_retained + invoice_isr_retained = 0 or (
      expense_account_id is not null and payment_mode is not null
      and purchase_order_id is null and document_kind = 'invoice' and ncf not like 'B17%'
      and invoice_itbis_retained + invoice_isr_retained
        < amount_goods + amount_services + itbis_facturado + isc + other_taxes + legal_tip
    ))
  );

alter function public.accounting_posting_side(text, text) rename to accounting_posting_side_without_invoice_withholding;
create function public.accounting_posting_side(p_event text, p_role text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_event = 'purchase_credit' and p_role in ('invoice_itbis_retained', 'invoice_isr_retained')
    then 'credit'
    else public.accounting_posting_side_without_invoice_withholding(p_event, p_role)
  end;
$$;
revoke all on function public.accounting_posting_side(text, text) from public, anon, authenticated;
grant execute on function public.accounting_posting_side(text, text) to service_role;

create or replace function public.create_payable_for_supplier_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total numeric(14, 2);
begin
  if new.record_status <> 'active' or new.payment_mode is null or new.purchase_order_id is not null
    or new.document_kind = 'credit_note' then
    return new;
  end if;
  v_total := new.amount_goods + new.amount_services + new.itbis_facturado + new.isc + new.other_taxes + new.legal_tip
    - new.invoice_itbis_retained - new.invoice_isr_retained;
  if v_total <= 0 then return new; end if;

  insert into public.payables (
    dealer_id, supplier_id, description, amount, currency, status, due_date, supplier_tax_document_id
  ) values (
    new.dealer_id, new.supplier_id,
    coalesce(nullif(btrim(new.note), ''),
      (case when new.document_kind = 'debit_note' then 'Nota de débito ' else 'Factura ' end) || new.ncf),
    v_total, new.currency, 'open', coalesce(new.due_date, new.issue_date), new.id
  );
  return new;
end;
$$;

create or replace function public.enqueue_supplier_document_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event uuid;
  v_expense numeric;
  v_tax numeric;
  v_metadata jsonb;
  v_overrides jsonb := '{}'::jsonb;
  v_vehicle_id uuid;
  v_withholding_account uuid;
  v_retained numeric := new.invoice_itbis_retained + new.invoice_isr_retained;
begin
  if new.record_status <> 'active' then return new; end if;
  if new.purchase_order_id is not null then
    select (array_agg(distinct poi.vehicle_id) filter (where poi.vehicle_id is not null))[1]
    into v_vehicle_id
    from public.purchase_order_items poi
    where poi.purchase_order_id = new.purchase_order_id and poi.dealer_id = new.dealer_id
    having count(distinct poi.vehicle_id) filter (where poi.vehicle_id is not null) = 1;
  end if;

  v_expense := new.amount_goods + new.amount_services + new.itbis_to_cost + new.isc + new.other_taxes + new.legal_tip;
  v_tax := greatest(new.itbis_facturado - new.itbis_to_cost, 0);
  if v_expense + v_tax <= 0 then return new; end if;
  if new.expense_account_id is not null then
    v_overrides := jsonb_build_object('inventory', new.expense_account_id);
  end if;
  if v_retained > 0 then
    select a.id into v_withholding_account
    from public.accounting_posting_rules r
    join public.accounting_accounts a on a.dealer_id = r.dealer_id and a.id = r.account_id
    where r.dealer_id = new.dealer_id and r.event_type = 'supplier_payment_withholding'
      and r.role = 'withholding_payable' and a.type = 'liability' and a.is_active and a.is_postable;
    if v_withholding_account is null then
      raise exception 'Configura la cuenta de retenciones por pagar antes de registrar esta factura.' using errcode = '23514';
    end if;
    if new.invoice_itbis_retained > 0 then
      v_overrides := v_overrides || jsonb_build_object('invoice_itbis_retained', v_withholding_account);
    end if;
    if new.invoice_isr_retained > 0 then
      v_overrides := v_overrides || jsonb_build_object('invoice_isr_retained', v_withholding_account);
    end if;
  end if;
  v_metadata := jsonb_build_object(
    'ncf', new.ncf, 'supplier_id', new.supplier_id, 'document_kind', new.document_kind,
    'purchase_order_id', new.purchase_order_id, 'vehicle_id', v_vehicle_id, 'account_overrides', v_overrides
  );
  v_event := public.enqueue_accounting_event(
    new.dealer_id,
    case when new.document_kind = 'credit_note' then 'supplier_credit_note' else 'purchase_credit' end,
    'supplier_tax_document', new.id, new.issue_date,
    case new.document_kind
      when 'credit_note' then 'Nota de crédito ' || new.ncf
      when 'debit_note' then 'Nota de débito ' || new.ncf
      else 'Compra ' || new.ncf
    end,
    jsonb_build_object('inventory', v_expense, 'tax_receivable', v_tax, 'accounts_payable', v_expense + v_tax - v_retained,
      'invoice_itbis_retained', new.invoice_itbis_retained, 'invoice_isr_retained', new.invoice_isr_retained),
    new.currency, new.exchange_rate, v_metadata, null, null, v_vehicle_id, null
  );
  perform public.process_accounting_event(v_event);
  if v_retained > 0 and not exists (
    select 1 from public.accounting_event_outbox where id = v_event and status = 'processed'
  ) then
    raise exception 'No se pudo contabilizar la factura con retenciones. Revisa las reglas contables y el período.' using errcode = '23514';
  end if;
  return new;
end;
$$;
