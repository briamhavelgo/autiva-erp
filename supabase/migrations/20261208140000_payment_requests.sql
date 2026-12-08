-- Solicitudes de pago con aprobación (patrón Citrus E.10):
--   requested -> validated (opcional) -> approved -> paid (transfer | check)
--   o rejected / cancelled.
-- Política opcional por dealer para exigir solicitud aprobada en egresos bancarios manuales.

-- ---------------------------------------------------------------------------
-- 1. Política de aprobación de egresos bancarios
-- ---------------------------------------------------------------------------
create table if not exists public.payment_approval_policies (
  dealer_id uuid primary key references public.dealers (id) on delete cascade,
  require_for_manual_bank_expenses boolean not null default false,
  min_amount_threshold numeric(14, 2) not null default 0 check (min_amount_threshold >= 0),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. Solicitudes de pago
-- ---------------------------------------------------------------------------
create table if not exists public.payment_requests (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  request_no bigint generated always as identity,
  request_type text not null check (request_type in ('payable', 'cash_expense', 'advance')),
  status text not null default 'requested'
    check (status in ('requested', 'validated', 'approved', 'rejected', 'paid', 'cancelled')),
  bank_account_id uuid not null references public.bank_accounts (id) on delete restrict,
  currency public.currency not null,
  amount numeric(14, 2) not null check (amount > 0),
  exchange_rate numeric(14, 6) check (exchange_rate is null or exchange_rate > 0),
  requested_payment_date date not null default current_date,
  preferred_method text not null default 'transfer' check (preferred_method in ('transfer', 'check')),
  supplier_id uuid,
  beneficiary_name text not null check (char_length(btrim(beneficiary_name)) >= 2),
  payable_id uuid references public.payables (id) on delete restrict,
  supplier_tax_document_id uuid references public.supplier_tax_documents (id) on delete restrict,
  itbis_retained numeric(14, 2) not null default 0 check (itbis_retained >= 0),
  isr_retention_type smallint check (isr_retention_type is null or isr_retention_type between 1 and 10),
  isr_retained numeric(14, 2) not null default 0 check (isr_retained >= 0),
  concept_id uuid references public.transaction_concepts (id) on delete restrict,
  counterparty_account_id uuid references public.accounting_accounts (id) on delete restrict,
  description text not null check (char_length(btrim(description)) >= 3),
  requested_by uuid not null references public.profiles (id) on delete restrict,
  requested_at timestamptz not null default now(),
  validated_by uuid references public.profiles (id) on delete set null,
  validated_at timestamptz,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  rejection_reason text,
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancelled_at timestamptz,
  cancel_reason text,
  paid_by uuid references public.profiles (id) on delete set null,
  paid_at timestamptz,
  payment_date date,
  payment_method text check (payment_method is null or payment_method in ('transfer', 'check')),
  payment_reference text check (payment_reference is null or char_length(btrim(payment_reference)) between 1 and 80),
  payment_id uuid references public.payments (id) on delete set null,
  transaction_id uuid references public.transactions (id) on delete set null,
  supplier_advance_id uuid references public.supplier_advances (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint payment_requests_supplier_fkey
    foreign key (supplier_id, dealer_id) references public.suppliers (id, dealer_id) on delete restrict,
  constraint payment_requests_type_targets_check check (
    (request_type = 'payable' and payable_id is not null and supplier_advance_id is null)
    or (request_type = 'advance' and supplier_id is not null and payable_id is null)
    or (request_type = 'cash_expense' and payable_id is null)
  ),
  constraint payment_requests_isr_type_check check (isr_retained = 0 or isr_retention_type is not null),
  constraint payment_requests_no_self_decision_check check (decided_by is null or decided_by <> requested_by),
  constraint payment_requests_status_fields_check check (
    (status = 'requested' and decided_by is null and decided_at is null and paid_by is null and paid_at is null and cancelled_by is null)
    or (status = 'validated' and validated_by is not null and validated_at is not null and decided_by is null and paid_by is null and cancelled_by is null)
    or (status = 'approved' and decided_by is not null and decided_at is not null and rejection_reason is null and paid_by is null and cancelled_by is null)
    or (status = 'rejected' and decided_by is not null and decided_at is not null and nullif(btrim(rejection_reason), '') is not null and paid_by is null)
    or (status = 'paid' and decided_by is not null and decided_at is not null and paid_by is not null and paid_at is not null and payment_method is not null and payment_date is not null)
    or (status = 'cancelled' and cancelled_by is not null and cancelled_at is not null and nullif(btrim(cancel_reason), '') is not null and paid_by is null)
  )
);

create index if not exists payment_requests_dealer_status_idx
  on public.payment_requests (dealer_id, status, created_at desc);

create index if not exists payment_requests_payable_active_idx
  on public.payment_requests (payable_id)
  where payable_id is not null and status in ('requested', 'validated', 'approved');

create unique index if not exists payment_requests_payment_id_idx
  on public.payment_requests (payment_id)
  where payment_id is not null;

create unique index if not exists payment_requests_transaction_id_idx
  on public.payment_requests (transaction_id)
  where transaction_id is not null;

create unique index if not exists payment_requests_supplier_advance_id_idx
  on public.payment_requests (supplier_advance_id)
  where supplier_advance_id is not null;

-- ---------------------------------------------------------------------------
-- 3. RLS (solo lectura autenticada; mutaciones vía RPC service_role)
-- ---------------------------------------------------------------------------
alter table public.payment_approval_policies enable row level security;
alter table public.payment_requests enable row level security;

revoke all on public.payment_approval_policies from anon, authenticated;
grant select on public.payment_approval_policies to authenticated;
grant all on public.payment_approval_policies to service_role;

revoke all on public.payment_requests from anon, authenticated;
grant select on public.payment_requests to authenticated;
grant all on public.payment_requests to service_role;

create policy payment_approval_policies_select on public.payment_approval_policies
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])))
    or (select public.is_superadmin())
  );

create policy payment_requests_select on public.payment_requests
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])))
    or (select public.is_superadmin())
  );

-- ---------------------------------------------------------------------------
-- 4. Guard opcional en egresos bancarios manuales
-- ---------------------------------------------------------------------------
create or replace function public.guard_bank_expense_payment_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_policy public.payment_approval_policies%rowtype;
begin
  if new.bank_account_id is not null
    and new.type = 'expense'
    and new.origin_type = 'manual'
    and new.document_kind = 'standard'
    and coalesce(current_setting('autiva.payment_request_execution', true), '') <> 'true'
  then
    select * into v_policy
    from public.payment_approval_policies p
    where p.dealer_id = new.dealer_id;

    if found and v_policy.require_for_manual_bank_expenses and new.amount >= v_policy.min_amount_threshold then
      raise exception 'Este egreso bancario requiere una solicitud de pago aprobada' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_guard_bank_expense_payment_request on public.transactions;
create trigger trg_guard_bank_expense_payment_request
  before insert on public.transactions
  for each row
  execute function public.guard_bank_expense_payment_request();

revoke all on function public.guard_bank_expense_payment_request() from public, anon, authenticated, service_role;
grant execute on function public.guard_bank_expense_payment_request() to service_role;

-- ---------------------------------------------------------------------------
-- 5. Helpers y RPCs de control
-- ---------------------------------------------------------------------------
create or replace function public.assert_payment_approver(p_dealer_id uuid, p_actor_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may verify approvers' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role in ('owner', 'admin', 'manager')
  ) then
    raise exception 'Solo propietario, administrador o gerente pueden aprobar o rechazar solicitudes de pago' using errcode = '42501';
  end if;
end;
$function$;

revoke all on function public.assert_payment_approver(uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.assert_payment_approver(uuid, uuid) to service_role;

create or replace function public.update_payment_approval_policy(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_require_for_manual_bank_expenses boolean,
  p_min_amount_threshold numeric default 0
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may update payment policy' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role in ('owner', 'admin')
  ) then
    raise exception 'Solo propietario o administrador pueden modificar la política de solicitudes de pago' using errcode = '42501';
  end if;
  if p_min_amount_threshold is null or p_min_amount_threshold < 0 then
    raise exception 'El monto mínimo debe ser cero o mayor' using errcode = '22023';
  end if;

  insert into public.payment_approval_policies (
    dealer_id, require_for_manual_bank_expenses, min_amount_threshold, updated_by, updated_at
  ) values (
    p_dealer_id, coalesce(p_require_for_manual_bank_expenses, false), p_min_amount_threshold, p_actor_id, now()
  )
  on conflict (dealer_id) do update
  set require_for_manual_bank_expenses = excluded.require_for_manual_bank_expenses,
      min_amount_threshold = excluded.min_amount_threshold,
      updated_by = excluded.updated_by,
      updated_at = now();
end;
$function$;

revoke all on function public.update_payment_approval_policy(uuid, uuid, boolean, numeric) from public, anon, authenticated, service_role;
grant execute on function public.update_payment_approval_policy(uuid, uuid, boolean, numeric) to service_role;

create or replace function public.create_payment_request(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_request_type text,
  p_bank_account_id uuid,
  p_amount numeric,
  p_beneficiary_name text,
  p_description text,
  p_requested_payment_date date default current_date,
  p_preferred_method text default 'transfer',
  p_exchange_rate numeric default null,
  p_supplier_id uuid default null,
  p_payable_id uuid default null,
  p_supplier_tax_document_id uuid default null,
  p_itbis_retained numeric default 0,
  p_isr_retention_type smallint default null,
  p_isr_retained numeric default 0,
  p_concept_id uuid default null,
  p_counterparty_account_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bank public.bank_accounts%rowtype;
  v_payable public.payables%rowtype;
  v_supplier public.suppliers%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_settled numeric(14, 2) := 0;
  v_reserved numeric(14, 2) := 0;
  v_beneficiary text;
  v_supplier_id uuid := p_supplier_id;
  v_doc_id uuid := p_supplier_tax_document_id;
  v_counterparty_account_id uuid := p_counterparty_account_id;
  v_request_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may create payment requests' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_request_type not in ('payable', 'cash_expense', 'advance') then
    raise exception 'Tipo de solicitud inválido' using errcode = '22023';
  end if;
  if p_preferred_method not in ('transfer', 'check') then
    raise exception 'Método preferido inválido' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto solicitado debe ser mayor que cero' using errcode = '22023';
  end if;
  if p_description is null or char_length(btrim(p_description)) < 3 then
    raise exception 'Indica una descripción de al menos tres caracteres' using errcode = '22023';
  end if;
  if coalesce(p_itbis_retained, 0) < 0 or coalesce(p_isr_retained, 0) < 0 or (coalesce(p_isr_retained, 0) > 0 and p_isr_retention_type is null) then
    raise exception 'Retenciones inválidas en la solicitud' using errcode = '22023';
  end if;

  select * into v_bank
  from public.bank_accounts b
  where b.id = p_bank_account_id and b.dealer_id = p_dealer_id;
  if not found or not v_bank.is_active then
    raise exception 'La cuenta bancaria no existe o está inactiva' using errcode = '23514';
  end if;

  if v_bank.currency = 'USD' and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'Indica una tasa de cambio válida para solicitudes en USD' using errcode = '22023';
  end if;

  if p_concept_id is not null then
    select * into v_concept
    from public.transaction_concepts c
    where c.id = p_concept_id and c.dealer_id = p_dealer_id and c.is_active;
    if not found or v_concept.scope not in ('banco', 'gasto') or v_concept.direction <> 'salida' then
      raise exception 'El concepto seleccionado no es válido para un egreso bancario' using errcode = '23514';
    end if;
    v_counterparty_account_id := null;
  elsif v_counterparty_account_id is not null then
    if not exists (
      select 1 from public.accounting_accounts a
      where a.id = v_counterparty_account_id and a.dealer_id = p_dealer_id and a.is_active and a.is_postable
    ) then
      raise exception 'La cuenta contable de contrapartida no es válida' using errcode = '23514';
    end if;
  end if;

  if p_request_type = 'payable' then
    if p_payable_id is null then
      raise exception 'Selecciona la cuenta por pagar para la solicitud' using errcode = '22023';
    end if;
    select * into v_payable
    from public.payables py
    where py.id = p_payable_id and py.dealer_id = p_dealer_id
    for update;
    if not found or v_payable.status <> 'open' then
      raise exception 'La cuenta por pagar no existe o no está abierta' using errcode = '23514';
    end if;
    if v_payable.currency <> v_bank.currency then
      raise exception 'La moneda de la cuenta bancaria debe coincidir con la cuenta por pagar' using errcode = '23514';
    end if;

    v_supplier_id := coalesce(v_supplier_id, v_payable.supplier_id);
    v_doc_id := coalesce(v_doc_id, v_payable.supplier_tax_document_id);

    select coalesce(sum(pm.amount), 0) into v_settled
    from public.payments pm
    where pm.payable_id = v_payable.id and pm.record_status = 'active';

    select coalesce(sum(pr.amount), 0) into v_reserved
    from public.payment_requests pr
    where pr.payable_id = v_payable.id
      and pr.dealer_id = p_dealer_id
      and pr.status in ('requested', 'validated', 'approved');

    if (v_settled + v_reserved + p_amount) > v_payable.amount then
      raise exception 'El monto solicitado supera el saldo disponible de la cuenta por pagar' using errcode = '23514';
    end if;
  elsif p_request_type = 'advance' then
    if p_payable_id is not null then
      raise exception 'Un anticipo no puede ligarse a una cuenta por pagar al crearse' using errcode = '22023';
    end if;
    if v_supplier_id is null then
      raise exception 'Selecciona el proveedor del anticipo' using errcode = '22023';
    end if;
  else
    if p_payable_id is not null then
      raise exception 'Un egreso bancario manual no lleva cuenta por pagar' using errcode = '22023';
    end if;
  end if;

  if v_supplier_id is not null then
    select * into v_supplier
    from public.suppliers s
    where s.id = v_supplier_id and s.dealer_id = p_dealer_id and s.is_active;
    if not found then
      raise exception 'El proveedor seleccionado no está disponible' using errcode = '23514';
    end if;
  end if;

  if v_doc_id is not null then
    if not exists (
      select 1 from public.supplier_tax_documents d
      where d.id = v_doc_id and d.dealer_id = p_dealer_id and d.record_status = 'active'
    ) then
      raise exception 'El documento fiscal del proveedor no está activo' using errcode = '23514';
    end if;
  end if;

  v_beneficiary := coalesce(nullif(btrim(coalesce(p_beneficiary_name, '')), ''), v_supplier.name);
  if v_beneficiary is null or char_length(v_beneficiary) < 2 then
    raise exception 'Indica el beneficiario de la solicitud' using errcode = '22023';
  end if;

  insert into public.payment_requests (
    dealer_id, request_type, status, bank_account_id, currency, amount, exchange_rate,
    requested_payment_date, preferred_method, supplier_id, beneficiary_name,
    payable_id, supplier_tax_document_id, itbis_retained, isr_retention_type, isr_retained,
    concept_id, counterparty_account_id, description, requested_by
  ) values (
    p_dealer_id, p_request_type, 'requested', v_bank.id, v_bank.currency, p_amount,
    case when v_bank.currency = 'USD' or v_doc_id is not null then p_exchange_rate else null end,
    coalesce(p_requested_payment_date, current_date), p_preferred_method, v_supplier_id, v_beneficiary,
    p_payable_id, v_doc_id, coalesce(p_itbis_retained, 0), p_isr_retention_type, coalesce(p_isr_retained, 0),
    p_concept_id, v_counterparty_account_id, btrim(p_description), p_actor_id
  )
  returning id into v_request_id;

  return v_request_id;
end;
$function$;

revoke all on function public.create_payment_request(uuid, uuid, text, uuid, numeric, text, text, date, text, numeric, uuid, uuid, uuid, numeric, smallint, numeric, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.create_payment_request(uuid, uuid, text, uuid, numeric, text, text, date, text, numeric, uuid, uuid, uuid, numeric, smallint, numeric, uuid, uuid) to service_role;

create or replace function public.validate_payment_request(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_request_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_req public.payment_requests%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may validate payment requests' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_req
  from public.payment_requests r
  where r.id = p_request_id and r.dealer_id = p_dealer_id
  for update;

  if not found then
    raise exception 'La solicitud de pago no existe' using errcode = 'P0002';
  end if;
  if v_req.status <> 'requested' then
    raise exception 'Solo se pueden validar solicitudes en estado Solicitada' using errcode = '23514';
  end if;

  update public.payment_requests
  set status = 'validated',
      validated_by = p_actor_id,
      validated_at = now()
  where id = v_req.id;
end;
$function$;

revoke all on function public.validate_payment_request(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.validate_payment_request(uuid, uuid, uuid) to service_role;

create or replace function public.decide_payment_request(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_request_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_req public.payment_requests%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may decide payment requests' using errcode = '42501';
  end if;
  perform public.assert_payment_approver(p_dealer_id, p_actor_id);

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decisión inválida' using errcode = '22023';
  end if;

  select * into v_req
  from public.payment_requests r
  where r.id = p_request_id and r.dealer_id = p_dealer_id
  for update;

  if not found then
    raise exception 'La solicitud de pago no existe' using errcode = 'P0002';
  end if;
  if v_req.status not in ('requested', 'validated') then
    raise exception 'La solicitud ya fue decidida o procesada' using errcode = '23514';
  end if;
  if v_req.requested_by = p_actor_id then
    raise exception 'No puedes aprobar ni rechazar tu propia solicitud de pago' using errcode = '42501';
  end if;

  if p_decision = 'rejected' then
    if v_reason is null or char_length(v_reason) < 5 then
      raise exception 'Indica un motivo de rechazo de al menos cinco caracteres' using errcode = '22023';
    end if;
    update public.payment_requests
    set status = 'rejected',
        decided_by = p_actor_id,
        decided_at = now(),
        rejection_reason = v_reason
    where id = v_req.id;
  else
    if v_req.request_type = 'payable' then
      if not exists (
        select 1 from public.payables p
        where p.id = v_req.payable_id and p.dealer_id = p_dealer_id and p.status = 'open'
      ) then
        raise exception 'La cuenta por pagar ya no está abierta' using errcode = '23514';
      end if;
    end if;
    update public.payment_requests
    set status = 'approved',
        decided_by = p_actor_id,
        decided_at = now(),
        rejection_reason = null
    where id = v_req.id;
  end if;
end;
$function$;

revoke all on function public.decide_payment_request(uuid, uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.decide_payment_request(uuid, uuid, uuid, text, text) to service_role;

create or replace function public.batch_approve_payment_requests(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_request_ids uuid[]
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_ids uuid[];
  v_req public.payment_requests%rowtype;
  v_count integer := 0;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may batch approve payment requests' using errcode = '42501';
  end if;
  perform public.assert_payment_approver(p_dealer_id, p_actor_id);

  select array_agg(distinct id order by id) into v_ids
  from unnest(coalesce(p_request_ids, array[]::uuid[])) as id
  where id is not null;

  if v_ids is null or cardinality(v_ids) = 0 then
    raise exception 'Selecciona al menos una solicitud para aprobar' using errcode = '22023';
  end if;

  for v_req in
    select * from public.payment_requests r
    where r.dealer_id = p_dealer_id and r.id = any(v_ids)
    order by r.id
    for update
  loop
    if v_req.status not in ('requested', 'validated') then
      raise exception 'Una o más solicitudes ya no están pendientes de aprobación' using errcode = '23514';
    end if;
    if v_req.requested_by = p_actor_id then
      raise exception 'No puedes aprobar tus propias solicitudes en aprobación masiva' using errcode = '42501';
    end if;
    if v_req.request_type = 'payable' and not exists (
      select 1 from public.payables p
      where p.id = v_req.payable_id and p.dealer_id = p_dealer_id and p.status = 'open'
    ) then
      raise exception 'Una cuenta por pagar asociada ya no está abierta' using errcode = '23514';
    end if;
    v_count := v_count + 1;
  end loop;

  if v_count <> cardinality(v_ids) then
    raise exception 'Una o más solicitudes no pertenecen a este concesionario' using errcode = 'P0002';
  end if;

  update public.payment_requests
  set status = 'approved',
      decided_by = p_actor_id,
      decided_at = now(),
      rejection_reason = null
  where dealer_id = p_dealer_id and id = any(v_ids);

  return v_count;
end;
$function$;

revoke all on function public.batch_approve_payment_requests(uuid, uuid, uuid[]) from public, anon, authenticated, service_role;
grant execute on function public.batch_approve_payment_requests(uuid, uuid, uuid[]) to service_role;

create or replace function public.cancel_payment_request(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_request_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_req public.payment_requests%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_role text;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may cancel payment requests' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if v_reason is null or char_length(v_reason) < 5 then
    raise exception 'Indica un motivo de cancelación de al menos cinco caracteres' using errcode = '22023';
  end if;

  select * into v_req
  from public.payment_requests r
  where r.id = p_request_id and r.dealer_id = p_dealer_id
  for update;

  if not found then
    raise exception 'La solicitud de pago no existe' using errcode = 'P0002';
  end if;
  if v_req.status not in ('requested', 'validated', 'approved') then
    raise exception 'No se puede cancelar una solicitud en su estado actual' using errcode = '23514';
  end if;

  select p.role into v_role from public.profiles p where p.id = p_actor_id and p.dealer_id = p_dealer_id;
  if v_req.requested_by <> p_actor_id and v_role not in ('owner', 'admin', 'manager') then
    raise exception 'Solo el solicitante o un aprobador pueden cancelar esta solicitud' using errcode = '42501';
  end if;

  update public.payment_requests
  set status = 'cancelled',
      cancelled_by = p_actor_id,
      cancelled_at = now(),
      cancel_reason = v_reason
  where id = v_req.id;
end;
$function$;

revoke all on function public.cancel_payment_request(uuid, uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.cancel_payment_request(uuid, uuid, uuid, text) to service_role;

create or replace function public.execute_payment_request(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_request_id uuid,
  p_method text,
  p_payment_date date default current_date,
  p_bank_account_id uuid default null,
  p_reference text default null,
  p_exchange_rate numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_req public.payment_requests%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_bank_id uuid;
  v_ref text := nullif(btrim(coalesce(p_reference, '')), '');
  v_date date := coalesce(p_payment_date, current_date);
  v_rate numeric(14, 6);
  v_payment_id uuid;
  v_advance_id uuid;
  v_tx_id uuid;
  v_post_account_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may execute payment requests' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_method not in ('transfer', 'check') then
    raise exception 'Método de ejecución inválido; usa transferencia o cheque' using errcode = '22023';
  end if;
  if p_method = 'check' and v_ref is null then
    raise exception 'Indica el número de cheque en la referencia' using errcode = '22023';
  end if;

  select * into v_req
  from public.payment_requests r
  where r.id = p_request_id and r.dealer_id = p_dealer_id
  for update;

  if not found then
    raise exception 'La solicitud de pago no existe' using errcode = 'P0002';
  end if;
  if v_req.status <> 'approved' then
    raise exception 'La solicitud debe estar aprobada antes de ejecutarse' using errcode = '23514';
  end if;
  if v_req.decided_by is null or v_req.decided_by = v_req.requested_by then
    raise exception 'La aprobación de la solicitud no cumple con la segregación de funciones' using errcode = '42501';
  end if;

  v_bank_id := coalesce(p_bank_account_id, v_req.bank_account_id);
  select * into v_bank
  from public.bank_accounts b
  where b.id = v_bank_id and b.dealer_id = p_dealer_id
  for update;
  if not found or not v_bank.is_active then
    raise exception 'La cuenta bancaria no existe o está inactiva' using errcode = '23514';
  end if;
  if v_bank.currency <> v_req.currency then
    raise exception 'La moneda de la cuenta bancaria no coincide con la solicitud' using errcode = '23514';
  end if;

  v_rate := coalesce(p_exchange_rate, v_req.exchange_rate);
  if v_req.currency = 'USD' and (v_rate is null or v_rate <= 0) then
    raise exception 'Indica una tasa de cambio válida para ejecutar el pago en USD' using errcode = '22023';
  end if;

  perform set_config('autiva.payment_request_execution', 'true', true);

  if v_req.request_type = 'payable' then
    v_payment_id := gen_random_uuid();
    perform public.record_supplier_payable_payment(
      p_dealer_id,
      p_actor_id,
      v_payment_id,
      v_req.payable_id,
      v_req.amount,
      v_date,
      p_method,
      v_req.description,
      v_req.supplier_tax_document_id,
      case when v_req.supplier_tax_document_id is not null then 2::smallint else null end,
      case when v_req.supplier_tax_document_id is not null or v_req.currency = 'USD' then coalesce(v_rate, 1) else null end,
      v_req.itbis_retained,
      v_req.isr_retention_type,
      v_req.isr_retained,
      null,
      v_bank.id,
      v_ref
    );
    select pm.transaction_id into v_tx_id from public.payments pm where pm.id = v_payment_id;
  elsif v_req.request_type = 'advance' then
    v_advance_id := gen_random_uuid();
    perform public.record_supplier_advance(
      p_dealer_id,
      p_actor_id,
      v_advance_id,
      v_req.supplier_id,
      v_req.amount,
      v_date,
      p_method,
      v_req.description,
      case when v_req.currency = 'USD' then v_rate else null end,
      null,
      v_bank.id,
      v_ref
    );
    select sa.transaction_id into v_tx_id from public.supplier_advances sa where sa.id = v_advance_id;
  else
    insert into public.transactions (
      dealer_id, bank_account_id, type, document_kind, amount, currency, date,
      counterparty, concept_id, counterparty_account_id,
      document_number, reference, exchange_rate, origin_type, note, created_by
    ) values (
      p_dealer_id, v_bank.id, 'expense', 'standard', v_req.amount, v_req.currency, v_date,
      v_req.beneficiary_name, v_req.concept_id,
      case when v_req.concept_id is null then v_req.counterparty_account_id else null end,
      case when p_method = 'check' then v_ref else null end,
      v_ref,
      case when v_req.currency = 'USD' then v_rate else null end,
      'manual',
      v_req.description,
      p_actor_id
    )
    returning id into v_tx_id;

    if v_req.concept_id is not null then
      select * into v_concept from public.transaction_concepts c where c.id = v_req.concept_id;
      v_post_account_id := v_concept.account_id;
    else
      v_post_account_id := v_req.counterparty_account_id;
    end if;

    if v_post_account_id is not null then
      perform public.post_manual_transaction(v_tx_id, v_post_account_id);
    end if;
  end if;

  update public.payment_requests
  set status = 'paid',
      bank_account_id = v_bank.id,
      payment_method = p_method,
      payment_reference = v_ref,
      payment_date = v_date,
      paid_by = p_actor_id,
      paid_at = now(),
      payment_id = v_payment_id,
      transaction_id = v_tx_id,
      supplier_advance_id = v_advance_id
  where id = v_req.id;

  perform set_config('autiva.payment_request_execution', '', true);

  return jsonb_build_object(
    'request_id', v_req.id,
    'payment_id', v_payment_id,
    'transaction_id', v_tx_id,
    'supplier_advance_id', v_advance_id
  );
end;
$function$;

revoke all on function public.execute_payment_request(uuid, uuid, uuid, text, date, uuid, text, numeric) from public, anon, authenticated, service_role;
grant execute on function public.execute_payment_request(uuid, uuid, uuid, text, date, uuid, text, numeric) to service_role;
