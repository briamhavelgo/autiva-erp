-- The finance page needs gross payable settlements even for viewer users,
-- while fiscal source documents and retention events remain hidden from them.
create or replace function public.get_payable_settlement_totals()
returns table (payable_id uuid, settled_amount numeric)
language sql
stable
security definer
set search_path = ''
as $function$
  select
    p.payable_id,
    sum(
      p.amount
      + case
          when fiscal_payment.record_status = 'active'
            then fiscal_payment.itbis_retained + fiscal_payment.isr_retained
          else 0
        end
    )::numeric as settled_amount
  from public.payments p
  join public.payables pa
    on pa.id = p.payable_id
   and pa.dealer_id = p.dealer_id
  left join public.supplier_tax_document_payments fiscal_payment
    on fiscal_payment.payment_id = p.id
   and fiscal_payment.dealer_id = p.dealer_id
  where p.payable_id is not null
    and p.record_status = 'active'
    and p.dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer']))
    and auth.uid() is not null
  group by p.payable_id;
$function$;

comment on function public.get_payable_settlement_totals() is
  'Returns tenant-scoped gross settled totals for finance summaries without exposing fiscal payment details.';

revoke all on function public.get_payable_settlement_totals() from public, anon, authenticated;
grant execute on function public.get_payable_settlement_totals() to authenticated;
