create or replace function public.get_supplier_credit_note_balances(
  p_dealer_id uuid,
  p_supplier_id uuid,
  p_note_ids uuid[] default null
)
returns table (
  note_id uuid,
  currency text,
  amount numeric,
  applied_amount numeric,
  available_amount numeric
)
language plpgsql
stable
security invoker
set search_path = ''
as $function$
begin
  if p_dealer_id is null or p_supplier_id is null then
    raise exception 'Invalid supplier credit note balance parameters' using errcode = '22023';
  end if;
  if auth.uid() is null
    or p_dealer_id is distinct from (select public.current_dealer_id())
    or not (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  then
    raise exception 'Not authorized to read supplier credit note balances' using errcode = '42501';
  end if;

  return query
  with active_notes as (
    select
      d.id,
      d.currency::text as currency,
      coalesce(d.amount_goods, 0) + coalesce(d.amount_services, 0)
        + coalesce(d.itbis_facturado, 0) + coalesce(d.isc, 0)
        + coalesce(d.other_taxes, 0) + coalesce(d.legal_tip, 0) as amount
    from public.supplier_tax_documents d
    where d.dealer_id = p_dealer_id
      and d.supplier_id = p_supplier_id
      and d.document_kind = 'credit_note'
      and d.record_status = 'active'
  ), note_balances as (
    select
      n.id,
      n.currency,
      n.amount,
      coalesce(sum(p.amount) filter (where p.record_status = 'active'), 0) as applied_amount
    from active_notes n
    left join public.payments p
      on p.dealer_id = p_dealer_id
     and p.credit_note_id = n.id
    group by n.id, n.currency, n.amount
  ), rows_to_return as (
    select
      null::uuid as note_id,
      b.currency,
      null::numeric as amount,
      null::numeric as applied_amount,
      round(sum(greatest(b.amount - b.applied_amount, 0)), 2) as available_amount,
      0 as row_order
    from note_balances b
    group by b.currency
    having sum(greatest(b.amount - b.applied_amount, 0)) > 0

    union all

    select
      b.id,
      b.currency,
      b.amount,
      b.applied_amount,
      greatest(b.amount - b.applied_amount, 0),
      1
    from note_balances b
    where p_note_ids is not null
      and b.id = any(p_note_ids)
  )
  select r.note_id, r.currency, r.amount, r.applied_amount, r.available_amount
  from rows_to_return r
  order by r.row_order, r.currency, r.note_id;
end;
$function$;

revoke all on function public.get_supplier_credit_note_balances(uuid, uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.get_supplier_credit_note_balances(uuid, uuid, uuid[]) to authenticated;
