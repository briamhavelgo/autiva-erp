alter table public.payments
  add column record_status text not null default 'active'
    check (record_status in ('active', 'voided')),
  add column void_reason text,
  add column voided_at timestamptz,
  add column voided_by uuid references public.profiles on delete set null,
  add column created_by uuid references public.profiles on delete set null,
  add constraint payments_record_status_details_check check (
    (record_status = 'active' and void_reason is null and voided_at is null and voided_by is null)
    or (record_status = 'voided' and nullif(btrim(void_reason), '') is not null and voided_at is not null)
  ),
  add constraint payments_id_dealer_unique unique (id, dealer_id);

alter table public.supplier_tax_document_payments
  add column payment_id uuid,
  add constraint supplier_tax_document_payments_payment_fk
    foreign key (payment_id, dealer_id) references public.payments (id, dealer_id) on delete restrict;

create unique index supplier_tax_document_payments_payment_unique_idx
  on public.supplier_tax_document_payments (payment_id)
  where payment_id is not null;

create table public.supplier_tax_606_reports (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  period text not null check (period ~ '^\d{4}(0[1-9]|1[0-2])$'),
  format_version text not null,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  record_count integer not null check (record_count between 1 and 10000),
  file_path text not null,
  generated_by uuid references public.profiles on delete set null,
  generated_at timestamptz not null default now(),
  prevalidation_status text not null default 'pending'
    check (prevalidation_status in ('pending', 'passed', 'failed')),
  prevalidation_notes text,
  prevalidated_at timestamptz,
  prevalidated_by uuid references public.profiles on delete set null,
  submission_status text not null default 'not_submitted'
    check (submission_status in ('not_submitted', 'submitted', 'rejected')),
  ofv_reference text,
  submission_notes text,
  submitted_at timestamptz,
  submitted_by uuid references public.profiles on delete set null,
  receipt_file_path text,
  updated_at timestamptz not null default now(),
  unique (id, dealer_id),
  check (file_path = dealer_id::text || '/606/' || id::text || '.txt'),
  check (receipt_file_path is null or receipt_file_path = dealer_id::text || '/606/' || id::text || '/receipt.' || split_part(receipt_file_path, '.', 2)),
  check (
    (prevalidation_status = 'pending' and prevalidated_at is null and prevalidated_by is null)
    or (prevalidation_status <> 'pending' and prevalidated_at is not null and prevalidated_by is not null)
  ),
  check (
    (submission_status = 'not_submitted' and submitted_at is null and submitted_by is null)
    or (submission_status <> 'not_submitted' and submitted_at is not null and submitted_by is not null)
  )
);

create index supplier_tax_606_reports_dealer_period_idx
  on public.supplier_tax_606_reports (dealer_id, period, generated_at desc);

alter table public.supplier_tax_606_reports enable row level security;
revoke all on public.supplier_tax_606_reports from anon, authenticated;
grant select on public.supplier_tax_606_reports to authenticated;
grant all on public.supplier_tax_606_reports to service_role;

create policy supplier_tax_606_reports_select on public.supplier_tax_606_reports
  for select to authenticated
  using ((dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))) or (select public.is_superadmin()));

update storage.buckets
set allowed_mime_types = array['application/pdf', 'application/xml', 'text/xml', 'image/jpeg', 'image/png', 'text/plain']
where id = 'tax-documents';

create or replace function public.record_supplier_payable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_payable_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_method text,
  p_note text,
  p_document_id uuid,
  p_payment_form smallint,
  p_exchange_rate numeric,
  p_itbis_retained numeric,
  p_isr_retention_type smallint,
  p_isr_retained numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_dealer uuid;
  v_actor_role text;
  v_actor_active boolean;
  v_payable public.payables%rowtype;
  v_document public.supplier_tax_documents%rowtype;
  v_existing_payment public.payments%rowtype;
  v_existing_event public.supplier_tax_document_payments%rowtype;
  v_existing_found boolean;
  v_event_found boolean;
  v_settled numeric(14, 2);
  v_retained numeric(14, 2) := 0;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server payment flow may record supplier payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_payable_id is null
    or p_amount is null or p_amount <= 0 or p_payment_date is null or p_method is null
    or p_method not in ('cash', 'transfer', 'card', 'credit', 'barter', 'credit_note', 'mixed')
    or p_itbis_retained is null or p_itbis_retained < 0 or p_isr_retained is null or p_isr_retained < 0
    or (p_isr_retained > 0 and p_isr_retention_type is null)
  then
    raise exception 'Invalid supplier payment details' using errcode = '22023';
  end if;

  select p.dealer_id, p.role::text, p.is_active
  into v_actor_dealer, v_actor_role, v_actor_active
  from public.profiles p
  where p.id = p_actor_id;
  if v_actor_dealer is distinct from p_dealer_id or v_actor_active is distinct from true
    or v_actor_role not in ('owner', 'admin', 'manager', 'finance')
  then
    raise exception 'Actor cannot record a supplier payment for this dealer' using errcode = '42501';
  end if;

  select * into v_existing_payment
  from public.payments p
  where p.id = p_payment_id;
  v_existing_found := found;
  if v_existing_found then
    select * into v_existing_event
    from public.supplier_tax_document_payments e
    where e.payment_id = p_payment_id;
    v_event_found := found;
    if v_existing_payment.dealer_id is distinct from p_dealer_id
      or v_existing_payment.payable_id is distinct from p_payable_id
      or v_existing_payment.amount is distinct from p_amount
      or v_existing_payment.date is distinct from p_payment_date
      or v_existing_payment.method is distinct from p_method
      or v_existing_payment.note is distinct from p_note
      or v_existing_payment.record_status <> 'active'
      or (p_document_id is null and v_event_found)
      or (p_document_id is not null and not v_event_found)
      or (v_event_found and (
        v_existing_event.dealer_id is distinct from p_dealer_id
        or v_existing_event.document_id is distinct from p_document_id
        or v_existing_event.paid_at is distinct from p_payment_date
        or v_existing_event.amount_paid is distinct from p_amount
        or v_existing_event.payment_form is distinct from p_payment_form
        or v_existing_event.exchange_rate is distinct from p_exchange_rate
        or v_existing_event.itbis_retained is distinct from p_itbis_retained
        or v_existing_event.isr_retention_type is distinct from p_isr_retention_type
        or v_existing_event.isr_retained is distinct from p_isr_retained
        or v_existing_event.record_status <> 'active'
      ))
    then
      raise exception 'Payment idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_payment_id;
  end if;

  select * into v_payable
  from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found or v_payable.status <> 'open' then
    raise exception 'Payable is not open for this dealer' using errcode = 'P0002';
  end if;

  if p_document_id is not null then
    if p_payment_form is null or p_payment_form not between 1 and 7
      or p_exchange_rate is null or p_exchange_rate <= 0
    then
      raise exception 'Fiscal payment details are incomplete' using errcode = '22023';
    end if;
    select * into v_document
    from public.supplier_tax_documents d
    where d.id = p_document_id and d.dealer_id = p_dealer_id
    for share;
    if not found or v_document.record_status <> 'active' then
      raise exception 'Supplier fiscal document is not active for this dealer' using errcode = 'P0002';
    end if;
    if v_document.supplier_id is null or v_payable.supplier_id is distinct from v_document.supplier_id then
      raise exception 'Supplier invoice does not match this payable' using errcode = '23514';
    end if;
    if v_document.currency <> v_payable.currency then
      raise exception 'Supplier invoice currency does not match this payable' using errcode = '23514';
    end if;
    if p_payment_date < v_document.issue_date then
      raise exception 'Payment date cannot precede the supplier invoice' using errcode = '23514';
    end if;
    if v_payable.currency = 'DOP' and p_exchange_rate <> 1 then
      raise exception 'DOP payments must use exchange rate 1' using errcode = '23514';
    end if;
    v_retained := p_itbis_retained + p_isr_retained;
  elsif p_itbis_retained <> 0 or p_isr_retained <> 0 or p_isr_retention_type is not null then
    raise exception 'Withholdings require a linked supplier fiscal document' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount + coalesce(e.itbis_retained, 0) + coalesce(e.isr_retained, 0)), 0)
  into v_settled
  from public.payments p
  left join public.supplier_tax_document_payments e
    on e.payment_id = p.id and e.dealer_id = p.dealer_id and e.record_status = 'active'
  where p.dealer_id = p_dealer_id and p.payable_id = p_payable_id and p.record_status = 'active';
  if v_settled + p_amount + v_retained > v_payable.amount + 0.005 then
    raise exception 'Payment exceeds the remaining payable balance' using errcode = '23514';
  end if;

  insert into public.payments (id, dealer_id, payable_id, amount, currency, method, date, note, created_by)
  values (p_payment_id, p_dealer_id, p_payable_id, p_amount, v_payable.currency, p_method, p_payment_date, p_note, p_actor_id);

  if p_document_id is not null then
    insert into public.supplier_tax_document_payments (
      dealer_id, document_id, payment_id, paid_at, amount_paid, payment_form,
      exchange_rate, itbis_retained, isr_retention_type, isr_retained, created_by
    ) values (
      p_dealer_id, p_document_id, p_payment_id, p_payment_date, p_amount, p_payment_form,
      p_exchange_rate, p_itbis_retained, p_isr_retention_type, p_isr_retained, p_actor_id
    );
  end if;

  update public.payables
  set status = case when v_settled + p_amount + v_retained >= v_payable.amount - 0.005 then 'paid'::public.payable_status else 'open'::public.payable_status end,
      paid_at = case when v_settled + p_amount + v_retained >= v_payable.amount - 0.005 then p_payment_date::timestamptz else null end
  where id = p_payable_id and dealer_id = p_dealer_id;
  return p_payment_id;
end;
$$;

revoke all on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric) from public, anon, authenticated;
grant execute on function public.record_supplier_payable_payment(uuid, uuid, uuid, uuid, numeric, date, text, text, uuid, smallint, numeric, numeric, smallint, numeric) to service_role;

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
