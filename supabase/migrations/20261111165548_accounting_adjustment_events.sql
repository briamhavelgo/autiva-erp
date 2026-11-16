-- Notas de crédito/débito aceptadas por DGII: evento contable separado y
-- referenciado, sin reescribir la factura original.

create or replace function public.enqueue_ecf_adjustment_accounting_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event uuid;
  v_entry_date date := coalesce(new.applied_at::date, new.created_at::date);
  v_revenue numeric := greatest(new.total - new.itbis, 0);
begin
  if new.status not in ('accepted', 'accepted_conditional') then
    return new;
  end if;
  if new.ecf_type = 'E34' then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'credit_note', 'credit_note', new.id, v_entry_date,
      'Nota de crédito ' || coalesce(new.encf, new.id::text),
      jsonb_build_object(
        'sales_revenue', v_revenue,
        'tax_payable', new.itbis,
        'accounts_receivable', new.total
      ),
      new.currency, 1,
      jsonb_build_object('original_invoice_id', new.original_invoice_id)
    );
    perform public.process_accounting_event(v_event);
  elsif new.ecf_type = 'E33' then
    v_event := public.enqueue_accounting_event(
      new.dealer_id, 'sale_credit', 'debit_note', new.id, v_entry_date,
      'Nota de débito ' || coalesce(new.encf, new.id::text),
      jsonb_build_object(
        'accounts_receivable', new.total,
        'sales_revenue', v_revenue,
        'tax_payable', new.itbis
      ),
      new.currency, 1,
      jsonb_build_object('original_invoice_id', new.original_invoice_id)
    );
    perform public.process_accounting_event(v_event);
  end if;
  return new;
end;
$function$;

create trigger ecf_adjustments_accounting_event
after insert or update of status on public.ecf_adjustments
for each row execute function public.enqueue_ecf_adjustment_accounting_event();

revoke all on function public.enqueue_ecf_adjustment_accounting_event() from public, anon, authenticated;
