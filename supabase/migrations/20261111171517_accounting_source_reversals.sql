-- Reversos contables por anulación de origen. No borra el asiento original:
-- crea el asiento inverso y marca el original como reversed.

create or replace function public.reverse_accounting_source(
  p_dealer_id uuid,
  p_source_type text,
  p_source_id uuid,
  p_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_original public.journal_entries%rowtype;
  v_reversal_id uuid;
begin
  if p_date is null or coalesce(btrim(p_reason), '') = '' then
    raise exception 'La fecha y el motivo del reverso son obligatorios.' using errcode = '22023';
  end if;
  select * into v_original
  from public.journal_entries
  where dealer_id = p_dealer_id
    and source_type = p_source_type
    and source_id = p_source_id
    and status = 'posted'
    and reversal_of is null
  order by posted_at desc
  limit 1
  for update;
  if not found then
    return null;
  end if;
  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = p_dealer_id and p.status = 'open'
      and p.starts_on <= p_date and p.ends_on >= p_date
  ) then
    raise exception 'No hay un período abierto para la fecha del reverso.' using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, reversal_of, created_by
  ) values (
    p_dealer_id, p_date, 'Reverso: ' || v_original.description,
    left(v_original.source_type || ':reversal', 200), v_original.source_id,
    v_original.id, auth.uid()
  ) returning id into v_reversal_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select
    dealer_id, v_reversal_id, account_id, credit, debit, currency,
    base_credit, base_debit, exchange_rate, memo
  from public.journal_lines
  where entry_id = v_original.id and dealer_id = p_dealer_id;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = v_reversal_id;
  update public.journal_entries
  set status = 'reversed'
  where id = v_original.id;

  return v_reversal_id;
end;
$function$;

create or replace function public.reverse_payment_accounting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.record_status = 'active' and new.record_status = 'voided' then
    perform public.reverse_accounting_source(new.dealer_id, 'payment_collection', new.id, new.voided_at::date, coalesce(new.void_reason, 'Pago anulado'));
    perform public.reverse_accounting_source(new.dealer_id, 'payment_supplier', new.id, new.voided_at::date, coalesce(new.void_reason, 'Pago anulado'));
  end if;
  return new;
end;
$function$;

create trigger payments_accounting_reversal
after update of record_status on public.payments
for each row execute function public.reverse_payment_accounting();

create or replace function public.reverse_supplier_payment_accounting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.record_status = 'active' and new.record_status = 'voided' then
    perform public.reverse_accounting_source(new.dealer_id, 'supplier_tax_payment', new.id, new.voided_at::date, coalesce(new.void_reason, 'Pago a proveedor anulado'));
  end if;
  return new;
end;
$function$;

create trigger supplier_tax_payments_accounting_reversal
after update of record_status on public.supplier_tax_document_payments
for each row execute function public.reverse_supplier_payment_accounting();

create or replace function public.reverse_adjustment_accounting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.status in ('accepted', 'accepted_conditional') and new.status in ('cancelled', 'rejected') then
    perform public.reverse_accounting_source(
      new.dealer_id,
      case when new.ecf_type = 'E34' then 'credit_note' else 'debit_note' end,
      new.id,
      coalesce(new.applied_at::date, current_date),
      'Nota ' || new.ecf_type || ' anulada'
    );
  end if;
  return new;
end;
$function$;

create trigger ecf_adjustments_accounting_reversal
after update of status on public.ecf_adjustments
for each row execute function public.reverse_adjustment_accounting();

revoke all on function public.reverse_accounting_source(uuid, text, uuid, date, text) from public, anon, authenticated;
revoke all on function public.reverse_payment_accounting() from public, anon, authenticated;
revoke all on function public.reverse_supplier_payment_accounting() from public, anon, authenticated;
revoke all on function public.reverse_adjustment_accounting() from public, anon, authenticated;
grant execute on function public.reverse_accounting_source(uuid, text, uuid, date, text) to service_role;
