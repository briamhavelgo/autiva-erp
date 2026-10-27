-- ANECF for one invoice whose e-NCF has not been sent to DGII or its recipient.
-- The request/response are retained here and in fiscal_artifacts; any ambiguous
-- transmission remains blocked and must be reconciled with DGII before action.

alter table public.ecf_transmissions
  drop constraint if exists ecf_transmissions_status_check,
  add constraint ecf_transmissions_status_check
    check (status in (
      'pending', 'signed', 'sent', 'not_sent', 'unknown', 'accepted',
      'accepted_conditional', 'rejected', 'error', 'annulment_pending',
      'annulment_unknown', 'annulled'
    ));

alter table public.ecf_transmissions
  add constraint ecf_transmissions_id_dealer_unique unique (id, dealer_id);

alter table public.ecf_rfce_transmissions
  drop constraint if exists ecf_rfce_transmissions_status_check,
  add constraint ecf_rfce_transmissions_status_check
    check (status in (
      'pending', 'signed', 'sent', 'not_sent', 'unknown', 'accepted',
      'accepted_conditional', 'rejected', 'error', 'annulment_pending',
      'annulment_unknown', 'annulled'
    ));

create table public.ecf_annulments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers(id) on delete restrict,
  invoice_id uuid not null,
  transmission_id uuid not null,
  encf text not null check (encf ~ '^E(31|32)[0-9]{10}$'),
  ecf_type text not null check (ecf_type in ('E31', 'E32')),
  reason text not null check (length(btrim(reason)) between 5 and 500),
  recipient_not_sent_confirmed boolean not null check (recipient_not_sent_confirmed),
  status text not null default 'prepared'
    check (status in ('prepared', 'sending', 'accepted', 'unknown')),
  attempts smallint not null default 0 check (attempts between 0 and 1),
  request_xml text not null check (length(request_xml) between 1 and 1048576),
  request_sha256 text not null check (request_sha256 ~ '^[a-f0-9]{64}$'),
  response jsonb,
  response_received_at timestamptz,
  response_sha256 text check (response_sha256 is null or response_sha256 ~ '^[a-f0-9]{64}$'),
  sent_at timestamptz,
  error text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  retain_until date not null default (current_date + interval '10 years')::date,
  unique (id, dealer_id),
  unique (dealer_id, invoice_id),
  foreign key (invoice_id, dealer_id)
    references public.invoices(id, dealer_id) on delete restrict,
  foreign key (transmission_id, dealer_id)
    references public.ecf_transmissions(id, dealer_id) on delete restrict,
  check (retain_until >= (created_at::date + interval '10 years')::date),
  check ((response is null and response_received_at is null and response_sha256 is null)
      or (response is not null and response_received_at is not null and response_sha256 is not null)),
  check ((status = 'prepared' and attempts = 0 and sent_at is null)
      or (status in ('sending', 'accepted', 'unknown') and attempts = 1 and sent_at is not null)),
  check (status <> 'accepted' or response is not null)
);

create index ecf_annulments_dealer_status_idx
  on public.ecf_annulments (dealer_id, status, created_at desc);

alter table public.ecf_annulments enable row level security;
revoke all on public.ecf_annulments from public, anon, authenticated;
grant select (id, dealer_id, invoice_id, encf, ecf_type, reason, status, attempts,
              response_received_at, sent_at, error, created_by, created_at, retain_until)
  on public.ecf_annulments to authenticated;
grant all on public.ecf_annulments to service_role;

create policy ecf_annulments_select on public.ecf_annulments
  for select to authenticated
  using (dealer_id = (select public.current_dealer_id()) or (select public.is_superadmin()));

create or replace function public.protect_ecf_annulment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if current_date < old.retain_until then
      raise exception 'La solicitud ANECF debe conservarse hasta %.', old.retain_until
        using errcode = '23514';
    end if;
    return old;
  end if;

  if row(new.id, new.dealer_id, new.invoice_id, new.transmission_id, new.encf,
         new.ecf_type, new.reason, new.recipient_not_sent_confirmed,
         new.request_xml, new.request_sha256, new.created_by, new.created_at)
     is distinct from
     row(old.id, old.dealer_id, old.invoice_id, old.transmission_id, old.encf,
         old.ecf_type, old.reason, old.recipient_not_sent_confirmed,
         old.request_xml, old.request_sha256, old.created_by, old.created_at) then
    raise exception 'La solicitud ANECF firmada y su atribución son inmutables.'
      using errcode = '23514';
  end if;
  if new.retain_until < old.retain_until then
    raise exception 'No se puede acortar la retención de una solicitud ANECF.'
      using errcode = '23514';
  end if;
  if old.response is not null
     and row(new.response, new.response_received_at, new.response_sha256)
         is distinct from row(old.response, old.response_received_at, old.response_sha256) then
    raise exception 'La respuesta DGII archivada es inmutable.' using errcode = '23514';
  end if;
  if (old.status = 'prepared' and new.status not in ('prepared', 'sending'))
     or (old.status = 'sending' and new.status not in ('sending', 'accepted', 'unknown'))
     or (old.status in ('accepted', 'unknown') and new.status <> old.status) then
    raise exception 'Transición ANECF inválida: % -> %.', old.status, new.status
      using errcode = '23514';
  end if;
  if old.attempts = 0 and new.attempts <> 1 and new.attempts <> 0 then
    raise exception 'La solicitud ANECF solo admite un intento de envío.' using errcode = '23514';
  end if;
  if old.attempts = 1 and new.attempts <> 1 then
    raise exception 'El contador de envío ANECF no puede retroceder.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger ecf_annulments_immutable
  before update or delete on public.ecf_annulments
  for each row execute function public.protect_ecf_annulment();
revoke all on function public.protect_ecf_annulment() from public, anon, authenticated;

create or replace function public.prepare_ecf_annulment(
  p_dealer_id uuid,
  p_invoice_id uuid,
  p_actor uuid,
  p_reason text,
  p_recipient_not_sent_confirmed boolean,
  p_request_xml text,
  p_request_sha256 text
)
returns public.ecf_annulments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.ecf_annulments%rowtype;
  v_invoice public.invoices%rowtype;
  v_transmission public.ecf_transmissions%rowtype;
  v_rfce public.ecf_rfce_transmissions%rowtype;
  v_actor public.profiles%rowtype;
  v_result public.ecf_annulments%rowtype;
  v_ecf_type text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server fiscal flow may prepare ANECF.' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) not between 5 and 500
     or p_recipient_not_sent_confirmed is distinct from true
     or p_request_xml is null or length(p_request_xml) not between 1 and 1048576
     or p_request_sha256 is null or p_request_sha256 !~ '^[a-f0-9]{64}$'
     or encode(extensions.digest(convert_to(p_request_xml, 'UTF8'), 'sha256'), 'hex') <> p_request_sha256 then
    raise exception 'Invalid ANECF request details or hash.' using errcode = '22023';
  end if;

  select * into v_actor from public.profiles p where p.id = p_actor;
  if not found or v_actor.dealer_id is distinct from p_dealer_id
     or v_actor.is_active is distinct from true
     or v_actor.role::text not in ('owner', 'admin', 'manager', 'finance') then
    raise exception 'Actor cannot annul e-CF for this dealer.' using errcode = '42501';
  end if;

  select * into v_existing
  from public.ecf_annulments a
  where a.dealer_id = p_dealer_id and a.invoice_id = p_invoice_id
  for update;
  if found then
    return v_existing;
  end if;

  select * into v_invoice
  from public.invoices i
  where i.id = p_invoice_id and i.dealer_id = p_dealer_id
  for update;
  if not found or v_invoice.status = 'cancelled'
     or v_invoice.ncf !~ '^E(31|32)[0-9]{10}$' then
    raise exception 'Only an active E31/E32 invoice can be annulled through ANECF.' using errcode = '23514';
  end if;
  v_ecf_type := left(v_invoice.ncf, 3);

  select * into v_transmission
  from public.ecf_transmissions t
  where t.invoice_id = p_invoice_id and t.dealer_id = p_dealer_id
  for update;
  if not found or v_transmission.encf is distinct from v_invoice.ncf
     or v_transmission.status not in ('pending', 'signed', 'not_sent', 'error')
     or v_transmission.attempts <> 0
     or v_transmission.track_id is not null
     or v_transmission.sent_at is not null
     or v_transmission.dgii_response is not null
     or v_transmission.response_received_at is not null
     or v_transmission.response_sha256 is not null then
    raise exception 'This e-CF was sent or its DGII state is uncertain; reconcile it before annulling.'
      using errcode = '23514';
  end if;

  if exists (
    select 1 from public.ecf_adjustments a
    where a.original_invoice_id = p_invoice_id and a.dealer_id = p_dealer_id
      and a.status <> 'cancelled'
  ) then
    raise exception 'An invoice with an e-CF adjustment cannot be annulled through ANECF.' using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.receivables r
    join public.amortizations a on a.receivable_id = r.id and a.dealer_id = r.dealer_id
    where r.dealer_id = p_dealer_id and r.sale_order_id = v_invoice.order_id
      and (a.paid_amount > 0 or a.status = 'paid')
  ) or exists (
    select 1
    from public.receivables r
    join public.payments p on p.receivable_id = r.id and p.dealer_id = r.dealer_id
    where r.dealer_id = p_dealer_id and r.sale_order_id = v_invoice.order_id
      and p.record_status = 'active'
  ) then
    raise exception 'The invoice has collections; issue an E34 credit note instead.' using errcode = '23514';
  end if;

  select * into v_rfce
  from public.ecf_rfce_transmissions r
  where r.invoice_id = p_invoice_id and r.dealer_id = p_dealer_id
  for update;
  if found then
    if v_rfce.status not in ('pending', 'signed', 'not_sent', 'error')
       or v_rfce.attempts <> 0 or v_rfce.sent_at is not null or v_rfce.dgii_response is not null then
      raise exception 'An RFCE transmission was attempted; reconcile its DGII state before annulling.'
        using errcode = '23514';
    end if;
    update public.ecf_rfce_transmissions
    set status = 'annulment_pending', last_error = null
    where id = v_rfce.id;
  end if;

  update public.ecf_transmissions
  set status = 'annulment_pending', error = null
  where id = v_transmission.id;

  insert into public.ecf_annulments (
    dealer_id, invoice_id, transmission_id, encf, ecf_type, reason,
    recipient_not_sent_confirmed, request_xml, request_sha256, created_by
  ) values (
    p_dealer_id, p_invoice_id, v_transmission.id, v_invoice.ncf, v_ecf_type,
    btrim(p_reason), true, p_request_xml, p_request_sha256, p_actor
  ) returning * into v_result;
  return v_result;
end;
$$;

revoke all on function public.prepare_ecf_annulment(uuid, uuid, uuid, text, boolean, text, text)
  from public, anon, authenticated;
grant execute on function public.prepare_ecf_annulment(uuid, uuid, uuid, text, boolean, text, text)
  to service_role;

create or replace function public.prevent_payment_during_ecf_annulment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_transmission_id uuid;
begin
  if new.record_status is distinct from 'active' then
    return new;
  end if;

  select t.id into v_transmission_id
  from public.receivables r
  join public.invoices i on i.order_id = r.sale_order_id and i.dealer_id = r.dealer_id
  join public.ecf_transmissions t on t.invoice_id = i.id and t.dealer_id = i.dealer_id
  where r.id = new.receivable_id and r.dealer_id = new.dealer_id
    and t.status in ('annulment_pending', 'annulment_unknown', 'annulled')
  for update of t;

  if found then
    raise exception 'No se pueden registrar cobros mientras el e-CF está en proceso de anulación o ya fue anulado.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger payments_insert_block_ecf_annulment
  before insert on public.payments
  for each row execute function public.prevent_payment_during_ecf_annulment();
create trigger payments_update_block_ecf_annulment
  before update of dealer_id, receivable_id, record_status on public.payments
  for each row execute function public.prevent_payment_during_ecf_annulment();
revoke all on function public.prevent_payment_during_ecf_annulment() from public, anon, authenticated;

-- Cancel a sale invoice only after a successful DGII ANECF response. ECF is not
-- added to the traditional 608 report; the response remains in the ANECF ledger.
create or replace function public.cancel_invoice_transaction(
  p_dealer_id uuid,
  p_invoice_id uuid,
  p_actor uuid,
  p_cancellation_type smallint,
  p_notes text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice record;
  v_cobros integer;
  v_vehicle_id uuid;
begin
  if p_cancellation_type is null or p_cancellation_type not between 1 and 10 then
    raise exception 'Tipo de anulación inválido' using errcode = 'check_violation';
  end if;

  select id, ncf, order_id, status into v_invoice
  from public.invoices
  where id = p_invoice_id and dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Factura no encontrada' using errcode = 'no_data_found';
  end if;
  if v_invoice.status = 'cancelled' then
    raise exception 'La factura ya está anulada' using errcode = 'check_violation';
  end if;
  if left(v_invoice.ncf, 1) = 'E' and not exists (
    select 1
    from public.ecf_annulments a
    join public.ecf_transmissions t
      on t.id = a.transmission_id and t.dealer_id = a.dealer_id
    where a.invoice_id = v_invoice.id and a.dealer_id = p_dealer_id
      and a.encf = v_invoice.ncf and a.status = 'accepted' and t.status = 'annulled'
      and a.response is not null and a.response_received_at is not null and a.response_sha256 is not null
  ) then
    raise exception 'El e-CF requiere una respuesta ANECF confirmada antes de cancelar la factura.'
      using errcode = 'check_violation';
  end if;

  select count(*) into v_cobros
  from public.amortizations a
  join public.receivables r on r.id = a.receivable_id
  where r.dealer_id = p_dealer_id
    and r.sale_order_id = v_invoice.order_id
    and (a.paid_amount > 0 or a.status = 'paid');
  if coalesce(v_cobros, 0) > 0 or exists (
    select 1
    from public.payments p
    join public.receivables r on r.id = p.receivable_id and r.dealer_id = p.dealer_id
    where p.dealer_id = p_dealer_id and r.sale_order_id = v_invoice.order_id
      and p.record_status = 'active'
  ) then
    raise exception 'La venta tiene cobros registrados; emite una nota de crédito en vez de anular' using errcode = 'check_violation';
  end if;

  update public.invoices
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = p_actor,
      cancellation_type = p_cancellation_type,
      cancellation_notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_invoice_id;

  if v_invoice.order_id is not null then
    select vehicle_id into v_vehicle_id
    from public.sale_orders
    where id = v_invoice.order_id and dealer_id = p_dealer_id;

    update public.receivables
    set status = 'cancelled'
    where dealer_id = p_dealer_id and sale_order_id = v_invoice.order_id and status <> 'cancelled';

    update public.sale_orders
    set status = 'cancelled'
    where id = v_invoice.order_id and dealer_id = p_dealer_id and status <> 'cancelled';

    if v_vehicle_id is not null then
      update public.vehicles
      set status = 'available'
      where id = v_vehicle_id and dealer_id = p_dealer_id and status = 'sold';
    end if;
  end if;

  return v_invoice.ncf;
end;
$$;

revoke all on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text)
  from public, anon, authenticated;
grant execute on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text)
  to service_role;

comment on table public.ecf_annulments is
  'Solicitud y respuesta ANECF por e-CF no enviado a DGII ni al receptor; los estados inciertos quedan bloqueados para reconciliación manual.';
