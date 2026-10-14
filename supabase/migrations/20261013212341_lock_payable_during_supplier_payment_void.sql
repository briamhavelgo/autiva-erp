create or replace function public.void_supplier_payable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_payable public.payables%rowtype;
  v_event public.supplier_tax_document_payments%rowtype;
  v_settled numeric(14, 2);
  v_actor_dealer uuid;
  v_actor_role text;
  v_actor_active boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server payment flow may void supplier payments' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;

  select p.dealer_id, p.role::text, p.is_active
  into v_actor_dealer, v_actor_role, v_actor_active
  from public.profiles p where p.id = p_actor_id;
  if v_actor_dealer is distinct from p_dealer_id or v_actor_active is distinct from true
    or v_actor_role not in ('owner', 'admin', 'manager', 'finance')
  then
    raise exception 'Actor cannot void a supplier payment for this dealer' using errcode = '42501';
  end if;

  select * into v_payment from public.payments p
  where p.id = p_payment_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payment.record_status <> 'active' or v_payment.payable_id is null then
    raise exception 'Payment is not active for this dealer' using errcode = 'P0002';
  end if;

  -- Payment registration and reversal serialize on the payable before recomputing its balance.
  select * into v_payable from public.payables p
  where p.id = v_payment.payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Payable is not available for this dealer' using errcode = 'P0002';
  end if;

  select * into v_event from public.supplier_tax_document_payments e
  where e.payment_id = p_payment_id and e.dealer_id = p_dealer_id
  for update;
  if not found or v_event.record_status <> 'active' then
    raise exception 'Linked fiscal payment is not active' using errcode = 'P0002';
  end if;

  update public.payments set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = p_payment_id and dealer_id = p_dealer_id;
  update public.supplier_tax_document_payments set record_status = 'voided', void_reason = btrim(p_reason), voided_at = now(), voided_by = p_actor_id
  where id = v_event.id and dealer_id = p_dealer_id;

  select coalesce(sum(p.amount + coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0)), 0)
  into v_settled
  from public.payments p
  left join public.supplier_tax_document_payments e
    on e.payment_id = p.id and e.dealer_id = p.dealer_id and e.record_status = 'active'
  where p.dealer_id = p_dealer_id and p.payable_id = v_payment.payable_id and p.record_status = 'active';
  update public.payables
  set status = case when v_settled >= amount - 0.005 then 'paid'::public.payable_status else 'open'::public.payable_status end,
      paid_at = case when v_settled >= amount - 0.005 then (select max(p.date)::timestamptz from public.payments p where p.dealer_id = p_dealer_id and p.payable_id = v_payment.payable_id and p.record_status = 'active') else null end
  where id = v_payment.payable_id and dealer_id = p_dealer_id;
end;
$$;

revoke all on function public.void_supplier_payable_payment(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.void_supplier_payable_payment(uuid, uuid, uuid, text) to service_role;
