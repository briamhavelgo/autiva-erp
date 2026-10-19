alter table public.payables
  add column is_609_reportable boolean not null default false;

comment on column public.payables.is_609_reportable is
  'The payable is for a service rendered by a non-resident and must enter the DGII 609 workflow.';

alter table public.foreign_service_payments
  add column isr_retention_type smallint;

alter table public.foreign_service_payments
  add constraint foreign_service_payments_isr_retention_type_check
    check (isr_retention_type is null or isr_retention_type between 1 and 9);

alter table public.foreign_service_payments
  add constraint foreign_service_payments_isr_type_required_check
    check (isr_retained = 0 or isr_retention_type is not null) not valid;

comment on column public.foreign_service_payments.isr_retention_type is
  'IR-17 retention classification (1-9). Required for new rows with ISR retained.';

create table public.tax_period_balances (
  dealer_id uuid not null references public.dealers on delete cascade,
  period text not null check (period ~ '^\d{4}(0[1-9]|1[0-2])$'),
  itbis_credit_balance numeric(14, 2) not null default 0 check (itbis_credit_balance >= 0),
  updated_by uuid references public.profiles on delete set null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (dealer_id, period)
);

create trigger tax_period_balances_updated
  before update on public.tax_period_balances
  for each row execute function public.set_updated_at();

alter table public.tax_period_balances enable row level security;
revoke all on public.tax_period_balances from anon, authenticated;
grant select, insert, update on public.tax_period_balances to authenticated;
grant all on public.tax_period_balances to service_role;

create policy tax_period_balances_select on public.tax_period_balances
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance'])))
    or (select public.is_superadmin())
  );

create policy tax_period_balances_insert on public.tax_period_balances
  for insert to authenticated
  with check (
    (dealer_id = (select public.current_dealer_id())
      and updated_by = (select auth.uid())
      and (select public.has_role(array['owner', 'admin', 'finance'])))
    or (select public.is_superadmin())
  );

create policy tax_period_balances_update on public.tax_period_balances
  for update to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'finance'])))
    or (select public.is_superadmin())
  )
  with check (
    (dealer_id = (select public.current_dealer_id())
      and updated_by = (select auth.uid())
      and (select public.has_role(array['owner', 'admin', 'finance'])))
    or (select public.is_superadmin())
  );

alter table public.dealers
  add column ecf_mandatory_at date;

create table public.ecf_contingency_authorizations (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  reference text not null check (length(btrim(reference)) between 1 and 120),
  reason text not null check (length(btrim(reason)) between 5 and 1000),
  valid_from date not null,
  valid_until date not null,
  document_path text not null check (length(btrim(document_path)) > 0),
  authorized_by uuid not null references public.profiles on delete restrict,
  revoked_at timestamptz,
  revoked_by uuid references public.profiles on delete restrict,
  created_at timestamptz not null default now(),
  unique (dealer_id, reference),
  check (valid_until >= valid_from),
  check ((revoked_at is null and revoked_by is null) or (revoked_at is not null and revoked_by is not null))
);

create index ecf_contingency_authorizations_dealer_period_idx
  on public.ecf_contingency_authorizations (dealer_id, valid_from, valid_until)
  where revoked_at is null;

alter table public.ecf_contingency_authorizations enable row level security;
revoke all on public.ecf_contingency_authorizations from anon, authenticated;
grant select, insert, update on public.ecf_contingency_authorizations to authenticated;
grant all on public.ecf_contingency_authorizations to service_role;

create policy ecf_contingency_authorizations_select on public.ecf_contingency_authorizations
  for select to authenticated
  using (dealer_id = (select public.current_dealer_id()) or (select public.is_superadmin()));

create policy ecf_contingency_authorizations_insert on public.ecf_contingency_authorizations
  for insert to authenticated
  with check (
    (dealer_id = (select public.current_dealer_id())
      and authorized_by = (select auth.uid())
      and (select public.has_role(array['owner', 'admin'])))
    or (select public.is_superadmin())
  );

create policy ecf_contingency_authorizations_update on public.ecf_contingency_authorizations
  for update to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin'])))
    or (select public.is_superadmin())
  )
  with check (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin'])))
    or (select public.is_superadmin())
  );

create or replace function public.protect_ecf_contingency_authorization()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'La autorización de contingencia debe conservarse como evidencia.'
      using errcode = '23514';
  end if;

  if (to_jsonb(new) - 'revoked_at' - 'revoked_by')
       is distinct from (to_jsonb(old) - 'revoked_at' - 'revoked_by') then
    raise exception 'La evidencia de autorización de contingencia es inmutable.'
      using errcode = '23514';
  end if;

  if old.revoked_at is not null or new.revoked_at is null or new.revoked_by is null then
    raise exception 'La contingencia sólo puede revocarse una vez.'
      using errcode = '23514';
  end if;

  if coalesce(auth.role(), '') <> 'service_role' and new.revoked_by is distinct from auth.uid() then
    raise exception 'El actor de revocación no coincide con la sesión.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

create trigger ecf_contingency_authorizations_immutable
  before update or delete on public.ecf_contingency_authorizations
  for each row execute function public.protect_ecf_contingency_authorization();

create or replace function public.enforce_ecf_mandatory_cutover()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_mandatory_at date;
  v_effective_date date;
begin
  if left(new.ncf, 1) <> 'B' then
    return new;
  end if;

  select d.ecf_mandatory_at into v_mandatory_at
  from public.dealers d
  where d.id = new.dealer_id;

  v_effective_date := greatest(current_date, new.issue_date);

  if v_mandatory_at is not null
     and v_effective_date >= v_mandatory_at
     and not exists (
       select 1
       from public.ecf_contingency_authorizations c
       where c.dealer_id = new.dealer_id
         and c.revoked_at is null
         and v_effective_date between c.valid_from and c.valid_until
     ) then
    raise exception 'La emisión NCF serie B está bloqueada desde % sin una contingencia DGII vigente y documentada.', v_mandatory_at
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger invoices_ecf_mandatory_cutover
  before insert or update of dealer_id, ncf, issue_date on public.invoices
  for each row execute function public.enforce_ecf_mandatory_cutover();

create or replace function public.prevent_fiscal_sequence_rewind()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.current < old.current then
    raise exception 'No se puede retroceder una secuencia fiscal.' using errcode = '23514';
  end if;
  return new;
end;
$$;

alter table public.ecf_sequences
  add constraint ecf_sequences_supported_type_check
    check (ecf_type in ('E31', 'E32', 'E33', 'E34')) not valid,
  add constraint ecf_sequences_authorized_range_check
    check (
      range_start between 1 and 9999999999
      and range_end between range_start and 9999999999
      and (current = 0 or current between range_start and range_end)
    ) not valid;

create trigger ecf_sequences_no_rewind
  before update of current on public.ecf_sequences
  for each row execute function public.prevent_fiscal_sequence_rewind();

alter table public.invoices
  add constraint invoices_id_dealer_unique unique (id, dealer_id);

alter table public.ecf_transmissions
  drop constraint ecf_transmissions_invoice_id_fkey,
  add constraint ecf_transmissions_invoice_dealer_fkey
    foreign key (invoice_id, dealer_id) references public.invoices (id, dealer_id) on delete restrict,
  add column dgii_response jsonb,
  add column response_received_at timestamptz,
  add column content_sha256 text,
  add column retain_until date not null default (current_date + interval '10 years')::date,
  add constraint ecf_transmissions_content_sha256_check
    check (content_sha256 is null or content_sha256 ~ '^[a-f0-9]{64}$'),
  add constraint ecf_transmissions_retention_check
    check (retain_until >= (created_at::date + interval '10 years')::date);

alter table public.ecf_transmissions
  drop constraint ecf_transmissions_status_check,
  add constraint ecf_transmissions_status_check
    check (status in ('pending', 'signed', 'sent', 'unknown', 'accepted', 'accepted_conditional', 'rejected', 'error'));

update public.ecf_transmissions
set retain_until = (created_at::date + interval '10 years')::date
where retain_until < (created_at::date + interval '10 years')::date;

create table public.ecf_adjustments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  original_invoice_id uuid not null,
  ecf_type text not null check (ecf_type in ('E33', 'E34')),
  modification_code text not null check (modification_code in ('1', '2', '3')),
  reason text not null check (length(btrim(reason)) between 5 and 1000),
  status text not null default 'draft'
    check (status in ('draft', 'pending', 'signed', 'sent', 'unknown', 'accepted', 'accepted_conditional', 'rejected', 'error', 'cancelled')),
  amount numeric(14, 2) not null check (amount >= 0),
  itbis numeric(14, 2) not null default 0 check (itbis >= 0),
  total numeric(14, 2) not null check (total >= 0),
  currency public.currency not null default 'DOP',
  encf text,
  sequence_expires_at date,
  signed_xml text,
  dgii_track_id text,
  dgii_response jsonb,
  error text,
  idempotency_key text not null check (length(btrim(idempotency_key)) between 8 and 200),
  security_code text,
  qr_url text,
  attempts integer not null default 0 check (attempts >= 0),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz,
  last_checked_at timestamptz,
  applied_at timestamptz,
  retain_until date not null default (current_date + interval '10 years')::date,
  unique (id, dealer_id),
  unique (dealer_id, idempotency_key),
  foreign key (original_invoice_id, dealer_id)
    references public.invoices (id, dealer_id) on delete restrict,
  check (abs(total - (amount + itbis)) <= 0.01),
  check (encf is null or encf ~ '^E(33|34)\d{10}$'),
  check (retain_until >= (created_at::date + interval '10 years')::date)
);

create unique index ecf_adjustments_encf_unique_idx
  on public.ecf_adjustments (encf)
  where encf is not null;
create index ecf_adjustments_dealer_status_idx
  on public.ecf_adjustments (dealer_id, status, created_at desc);
create index ecf_adjustments_original_invoice_idx
  on public.ecf_adjustments (original_invoice_id, created_at desc);

create trigger ecf_adjustments_updated
  before update on public.ecf_adjustments
  for each row execute function public.set_updated_at();

create or replace function public.validate_ecf_adjustment_origin()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ncf text;
begin
  select i.ncf into v_ncf
  from public.invoices i
  where i.id = new.original_invoice_id and i.dealer_id = new.dealer_id;

  if v_ncf is null or left(v_ncf, 3) not in ('E31', 'E32') then
    raise exception 'E33/E34 requiere una factura electrónica E31 o E32 del mismo dealer.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger ecf_adjustments_validate_origin
  before insert or update of dealer_id, original_invoice_id on public.ecf_adjustments
  for each row execute function public.validate_ecf_adjustment_origin();

alter table public.ecf_adjustments enable row level security;
revoke all on public.ecf_adjustments from anon, authenticated;
grant select on public.ecf_adjustments to authenticated;
grant all on public.ecf_adjustments to service_role;

create policy ecf_adjustments_select on public.ecf_adjustments
  for select to authenticated
  using (dealer_id = (select public.current_dealer_id()) or (select public.is_superadmin()));

create or replace function public.reserve_ecf_adjustment(
  p_dealer_id uuid,
  p_original_invoice_id uuid,
  p_ecf_type text,
  p_modification_code text,
  p_amount numeric,
  p_itbis numeric,
  p_total numeric,
  p_currency public.currency,
  p_reason text,
  p_idempotency_key text,
  p_actor uuid
)
returns public.ecf_adjustments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing public.ecf_adjustments%rowtype;
  v_invoice public.invoices%rowtype;
  v_actor public.profiles%rowtype;
  v_encf text;
  v_expires_at date;
  v_pending_balance numeric(14, 2);
  v_result public.ecf_adjustments%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server fiscal flow may reserve e-CF adjustments.' using errcode = '42501';
  end if;

  select * into v_existing
  from public.ecf_adjustments a
  where a.dealer_id = p_dealer_id and a.idempotency_key = p_idempotency_key
  for update;
  if found then
    if v_existing.original_invoice_id is distinct from p_original_invoice_id
       or v_existing.ecf_type is distinct from p_ecf_type
       or v_existing.modification_code is distinct from p_modification_code
       or v_existing.amount is distinct from p_amount
       or v_existing.itbis is distinct from p_itbis
       or v_existing.total is distinct from p_total
       or v_existing.currency is distinct from p_currency
       or v_existing.reason is distinct from btrim(p_reason) then
      raise exception 'The adjustment idempotency key is associated with different data.' using errcode = '23505';
    end if;
    return v_existing;
  end if;

  if p_ecf_type not in ('E33', 'E34')
     or p_modification_code not in ('1', '2', '3')
     or p_amount is null or p_amount < 0
     or p_itbis is null or p_itbis < 0
     or p_total is null or p_total < 0
     or abs(p_total - (p_amount + p_itbis)) > 0.01
     or (p_modification_code = '2' and p_total <> 0)
     or (p_modification_code <> '2' and p_total <= 0)
     or (p_ecf_type = 'E33' and p_modification_code = '1')
     or p_reason is null or length(btrim(p_reason)) < 5
     or p_idempotency_key is null or length(btrim(p_idempotency_key)) < 8 then
    raise exception 'Invalid e-CF adjustment details.' using errcode = '22023';
  end if;

  select * into v_actor from public.profiles p where p.id = p_actor;
  if not found or v_actor.dealer_id is distinct from p_dealer_id
     or v_actor.is_active is distinct from true
     or v_actor.role::text not in ('owner', 'admin', 'manager', 'finance') then
    raise exception 'Actor cannot reserve an e-CF adjustment for this dealer.' using errcode = '42501';
  end if;

  select * into v_invoice
  from public.invoices i
  where i.id = p_original_invoice_id and i.dealer_id = p_dealer_id
  for share;
  if not found or left(v_invoice.ncf, 3) not in ('E31', 'E32')
     or not exists (
       select 1 from public.ecf_transmissions t
       where t.invoice_id = v_invoice.id and t.dealer_id = p_dealer_id
         and t.status in ('accepted', 'accepted_conditional')
     ) then
    raise exception 'The original E31/E32 invoice is not accepted by DGII.' using errcode = '23514';
  end if;
  if p_currency is distinct from v_invoice.currency then
    raise exception 'Adjustment currency must match the original invoice.' using errcode = '23514';
  end if;
  select coalesce(
    (
      select greatest(
        r.total - coalesce(sum(p.amount + p.itbis_retained) filter (where p.record_status = 'active'), 0),
        0
      )
      from public.receivables r
      left join public.payments p
        on p.receivable_id = r.id and p.dealer_id = r.dealer_id
      where r.sale_order_id = v_invoice.order_id and r.dealer_id = p_dealer_id
      group by r.id, r.total
      limit 1
    ),
    v_invoice.total
  ) into v_pending_balance;

  if p_ecf_type = 'E34' and p_total > v_pending_balance + 0.01 then
    raise exception 'A credit note cannot exceed the original invoice total.' using errcode = '23514';
  end if;
  if p_ecf_type = 'E34' and p_modification_code = '1'
     and abs(p_total - v_pending_balance) > 0.01 then
    raise exception 'A cancellation credit note must equal the pending balance.' using errcode = '23514';
  end if;

  v_encf := public.next_encf(p_dealer_id, p_ecf_type);
  select s.expires_at into v_expires_at
  from public.ecf_sequences s
  where s.dealer_id = p_dealer_id and s.ecf_type = p_ecf_type;

  insert into public.ecf_adjustments (
    dealer_id, original_invoice_id, ecf_type, modification_code, reason,
    status, amount, itbis, total, currency, encf, sequence_expires_at,
    idempotency_key, created_by
  ) values (
    p_dealer_id, p_original_invoice_id, p_ecf_type, p_modification_code,
    btrim(p_reason), 'pending', p_amount, p_itbis, p_total, p_currency,
    v_encf, v_expires_at, btrim(p_idempotency_key), p_actor
  ) returning * into v_result;

  return v_result;
end;
$$;

revoke all on function public.reserve_ecf_adjustment(uuid, uuid, text, text, numeric, numeric, numeric, public.currency, text, text, uuid)
  from public, anon, authenticated;
grant execute on function public.reserve_ecf_adjustment(uuid, uuid, text, text, numeric, numeric, numeric, public.currency, text, text, uuid)
  to service_role;

create or replace function public.apply_accepted_ecf_adjustment(
  p_adjustment_id uuid,
  p_dealer_id uuid
)
returns public.ecf_adjustments
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_adjustment public.ecf_adjustments%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server fiscal flow may apply e-CF adjustments.' using errcode = '42501';
  end if;

  select * into v_adjustment
  from public.ecf_adjustments a
  where a.id = p_adjustment_id and a.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'e-CF adjustment not found.' using errcode = 'P0002';
  end if;
  if v_adjustment.applied_at is not null then
    return v_adjustment;
  end if;
  if v_adjustment.status not in ('accepted', 'accepted_conditional') then
    raise exception 'Only an accepted e-CF adjustment can be applied.' using errcode = '23514';
  end if;

  update public.ecf_adjustments
  set applied_at = now()
  where id = p_adjustment_id and dealer_id = p_dealer_id
  returning * into v_adjustment;
  return v_adjustment;
end;
$$;

revoke all on function public.apply_accepted_ecf_adjustment(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.apply_accepted_ecf_adjustment(uuid, uuid)
  to service_role;

create table public.ecf_rfce_transmissions (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  invoice_id uuid not null,
  encf text not null check (encf ~ '^E32\d{10}$'),
  security_code text,
  signed_xml text,
  sha256 text check (sha256 is null or sha256 ~ '^[a-f0-9]{64}$'),
  status text not null default 'pending'
    check (status in ('pending', 'signed', 'sent', 'unknown', 'accepted', 'conditional', 'rejected', 'error')),
  dgii_response jsonb,
  attempts integer not null default 0 check (attempts >= 0),
  sent_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  retain_until date not null default (current_date + interval '10 years')::date,
  unique (id, dealer_id),
  unique (invoice_id),
  unique (dealer_id, encf),
  foreign key (invoice_id, dealer_id)
    references public.invoices (id, dealer_id) on delete restrict,
  check (retain_until >= (created_at::date + interval '10 years')::date)
);

create index ecf_rfce_transmissions_dealer_status_idx
  on public.ecf_rfce_transmissions (dealer_id, status, created_at desc);

create trigger ecf_rfce_transmissions_updated
  before update on public.ecf_rfce_transmissions
  for each row execute function public.set_updated_at();

create or replace function public.validate_ecf_rfce_origin()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_ncf text;
  v_total numeric(14, 2);
  v_currency public.currency;
  v_exchange_rate numeric(14, 6);
  v_amount_dop numeric(14, 2);
begin
  select i.ncf, i.total, i.currency, so.exchange_rate
  into v_ncf, v_total, v_currency, v_exchange_rate
  from public.invoices i
  join public.sale_orders so on so.id = i.order_id and so.dealer_id = i.dealer_id
  where i.id = new.invoice_id and i.dealer_id = new.dealer_id;

  if v_ncf is null or left(v_ncf, 3) <> 'E32' or new.encf <> v_ncf then
    raise exception 'RFCE requiere la factura E32 correspondiente del mismo dealer.'
      using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.ecf_transmissions t
    where t.invoice_id = new.invoice_id and t.dealer_id = new.dealer_id
      and t.status in ('accepted', 'accepted_conditional')
      and t.signed_xml is not null
  ) then
    raise exception 'El e-CF E32 debe estar firmado y aceptado por la DGII antes del RFCE.'
      using errcode = '23514';
  end if;

  if v_currency = 'USD' then
    if coalesce(v_exchange_rate, 0) <= 0 then
      raise exception 'El RFCE requiere una tasa de cambio válida.' using errcode = '23514';
    end if;
    v_amount_dop := round(v_total * v_exchange_rate, 2);
  else
    v_amount_dop := v_total;
  end if;

  if v_amount_dop < 0 or v_amount_dop >= 250000 then
    raise exception 'El RFCE sólo aplica a e-CF E32 por debajo de RD$250,000.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger ecf_rfce_transmissions_validate_origin
  before insert or update of dealer_id, invoice_id, encf on public.ecf_rfce_transmissions
  for each row execute function public.validate_ecf_rfce_origin();

alter table public.ecf_rfce_transmissions enable row level security;
revoke all on public.ecf_rfce_transmissions from anon, authenticated;
grant select on public.ecf_rfce_transmissions to authenticated;
grant all on public.ecf_rfce_transmissions to service_role;

create policy ecf_rfce_transmissions_select on public.ecf_rfce_transmissions
  for select to authenticated
  using (dealer_id = (select public.current_dealer_id()) or (select public.is_superadmin()));

create table public.fiscal_artifacts (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  artifact_type text not null check (length(btrim(artifact_type)) between 1 and 80),
  source_table text not null check (length(btrim(source_table)) between 1 and 80),
  source_id uuid not null,
  invoice_id uuid,
  ecf_adjustment_id uuid,
  ecf_rfce_transmission_id uuid,
  storage_path text,
  content_text text,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  mime_type text not null check (length(btrim(mime_type)) > 0),
  metadata jsonb not null default '{}'::jsonb,
  dgii_response jsonb,
  issued_at timestamptz not null default now(),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  retain_until date not null default (current_date + interval '10 years')::date,
  unique (dealer_id, artifact_type, source_table, source_id),
  foreign key (invoice_id, dealer_id)
    references public.invoices (id, dealer_id) on delete restrict,
  foreign key (ecf_adjustment_id, dealer_id)
    references public.ecf_adjustments (id, dealer_id) on delete restrict,
  foreign key (ecf_rfce_transmission_id, dealer_id)
    references public.ecf_rfce_transmissions (id, dealer_id) on delete restrict,
  check (storage_path is not null or content_text is not null),
  check (retain_until >= (created_at::date + interval '10 years')::date)
);

create index fiscal_artifacts_dealer_type_idx
  on public.fiscal_artifacts (dealer_id, artifact_type, issued_at desc);
create index fiscal_artifacts_retain_until_idx
  on public.fiscal_artifacts (retain_until);

create or replace function public.protect_immutable_fiscal_artifact()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if current_date < old.retain_until then
      raise exception 'El artefacto fiscal debe conservarse hasta %.', old.retain_until
        using errcode = '23514';
    end if;
    return old;
  end if;

  if new.retain_until < old.retain_until then
    raise exception 'No se puede acortar la retención de un artefacto fiscal.'
      using errcode = '23514';
  end if;

  if (to_jsonb(new) - 'retain_until') is distinct from (to_jsonb(old) - 'retain_until') then
    raise exception 'El contenido archivado de un artefacto fiscal es inmutable.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger fiscal_artifacts_immutable
  before update or delete on public.fiscal_artifacts
  for each row execute function public.protect_immutable_fiscal_artifact();

create or replace function public.protect_fiscal_retention_period()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if current_date < old.retain_until then
      raise exception 'El registro fiscal debe conservarse hasta %.', old.retain_until
        using errcode = '23514';
    end if;
    return old;
  end if;

  if new.retain_until < old.retain_until then
    raise exception 'No se puede acortar la retención de un registro fiscal.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger ecf_transmissions_retention
  before update or delete on public.ecf_transmissions
  for each row execute function public.protect_fiscal_retention_period();
create trigger ecf_adjustments_retention
  before update or delete on public.ecf_adjustments
  for each row execute function public.protect_fiscal_retention_period();
create trigger ecf_rfce_transmissions_retention
  before update or delete on public.ecf_rfce_transmissions
  for each row execute function public.protect_fiscal_retention_period();

alter table public.fiscal_artifacts enable row level security;
revoke all on public.fiscal_artifacts from anon, authenticated;
grant select on public.fiscal_artifacts to authenticated;
grant all on public.fiscal_artifacts to service_role;

create policy fiscal_artifacts_select on public.fiscal_artifacts
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance'])))
    or (select public.is_superadmin())
  );

create table public.b17_sequences (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  range_start bigint not null check (range_start between 1 and 99999999),
  range_end bigint not null check (range_end between range_start and 99999999),
  current bigint not null default 0,
  valid_until date not null,
  approval_reference text not null check (length(btrim(approval_reference)) between 1 and 120),
  enabled boolean not null default true,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dealer_id),
  check (current = 0 or current between range_start and range_end)
);

create trigger b17_sequences_updated
  before update on public.b17_sequences
  for each row execute function public.set_updated_at();

create trigger b17_sequences_no_rewind
  before update of current on public.b17_sequences
  for each row execute function public.prevent_fiscal_sequence_rewind();

alter table public.b17_sequences enable row level security;
revoke all on public.b17_sequences from anon, authenticated;
grant select, insert, update on public.b17_sequences to authenticated;
grant all on public.b17_sequences to service_role;

create policy b17_sequences_select on public.b17_sequences
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance'])))
    or (select public.is_superadmin())
  );

create policy b17_sequences_insert on public.b17_sequences
  for insert to authenticated
  with check (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin'])))
    or (select public.is_superadmin())
  );

create policy b17_sequences_update on public.b17_sequences
  for update to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin'])))
    or (select public.is_superadmin())
  )
  with check (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin'])))
    or (select public.is_superadmin())
  );

alter table public.supplier_tax_documents
  alter column source_file_path drop not null,
  add column b17_payment_id uuid,
  add constraint supplier_tax_documents_b17_payment_fkey
    foreign key (b17_payment_id, dealer_id) references public.payments (id, dealer_id) on delete restrict,
  add constraint supplier_tax_documents_source_or_b17_check
    check (source_file_path is not null or ncf like 'B17%'),
  add constraint supplier_tax_documents_b17_payment_required_check
    check ((ncf like 'B17%' and b17_payment_id is not null) or (ncf not like 'B17%' and b17_payment_id is null)) not valid;

create unique index supplier_tax_documents_b17_payment_unique_idx
  on public.supplier_tax_documents (b17_payment_id)
  where b17_payment_id is not null;

create or replace function public.issue_b17_from_foreign_payment(p_payment_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments%rowtype;
  v_payable public.payables%rowtype;
  v_supplier public.suppliers%rowtype;
  v_foreign public.foreign_service_payments%rowtype;
  v_sequence public.b17_sequences%rowtype;
  v_existing public.supplier_tax_documents%rowtype;
  v_document_id uuid := gen_random_uuid();
  v_ncf text;
  v_payment_form smallint;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server fiscal flow may issue B17 documents.' using errcode = '42501';
  end if;

  select * into v_payment
  from public.payments p
  where p.id = p_payment_id
  for update;

  if not found or v_payment.record_status <> 'active' or v_payment.payable_id is null then
    raise exception 'Active supplier payment not found.' using errcode = 'P0002';
  end if;

  select * into v_existing
  from public.supplier_tax_documents d
  where d.b17_payment_id = p_payment_id;
  if found then
    return jsonb_build_object('document_id', v_existing.id, 'ncf', v_existing.ncf);
  end if;

  if exists (
    select 1 from public.supplier_tax_document_payments e where e.payment_id = p_payment_id
  ) then
    raise exception 'The payment is already linked to another fiscal document.' using errcode = '23505';
  end if;

  select * into v_payable
  from public.payables p
  where p.id = v_payment.payable_id and p.dealer_id = v_payment.dealer_id
  for share;

  if not found or not v_payable.is_609_reportable or v_payable.supplier_id is null then
    raise exception 'The payable is not classified as a reportable foreign service.' using errcode = '23514';
  end if;

  select * into v_supplier
  from public.suppliers s
  where s.id = v_payable.supplier_id and s.dealer_id = v_payment.dealer_id
  for share;

  if not found or not v_supplier.is_foreign then
    raise exception 'B17 requires a non-resident supplier.' using errcode = '23514';
  end if;

  select * into v_foreign
  from public.foreign_service_payments f
  where f.payment_id = p_payment_id and f.dealer_id = v_payment.dealer_id
  for update;

  if not found then
    raise exception 'Create the linked 609 foreign-service record before issuing B17.' using errcode = '23514';
  end if;

  if v_foreign.isr_retained > 0 and v_foreign.isr_retention_type is null then
    raise exception 'ISR retention type is required before issuing B17.' using errcode = '23514';
  end if;

  select * into v_sequence
  from public.b17_sequences s
  where s.dealer_id = v_payment.dealer_id and s.enabled
  for update;

  if not found then
    raise exception 'No approved B17 range is enabled for this dealer.' using errcode = 'P0002';
  end if;
  if v_sequence.valid_until < v_payment.date or v_sequence.valid_until < current_date then
    raise exception 'The approved B17 range expired on %.', v_sequence.valid_until using errcode = '23514';
  end if;
  if v_sequence.current >= v_sequence.range_end then
    raise exception 'The approved B17 range is exhausted.' using errcode = '22003';
  end if;

  v_sequence.current := greatest(v_sequence.current + 1, v_sequence.range_start);
  update public.b17_sequences
  set current = v_sequence.current
  where id = v_sequence.id;
  v_ncf := 'B17' || lpad(v_sequence.current::text, 8, '0');

  v_payment_form := case v_payment.method
    when 'cash' then 1
    when 'transfer' then 2
    when 'card' then 3
    when 'credit' then 4
    when 'barter' then 5
    when 'credit_note' then 6
    else 7
  end;

  insert into public.supplier_tax_documents (
    id, dealer_id, supplier_id, supplier_name, ncf, ecf_status,
    source_file_path, source_mime, issue_date, expense_type, currency,
    exchange_rate, amount_services, default_payment_form, created_by,
    b17_payment_id
  ) values (
    v_document_id, v_payment.dealer_id, v_supplier.id, v_supplier.name, v_ncf,
    'not_applicable', null, 'application/pdf', v_payment.date, 2,
    v_foreign.currency, v_foreign.exchange_rate, v_foreign.amount,
    v_payment_form, v_payment.created_by, p_payment_id
  );

  insert into public.supplier_tax_document_payments (
    dealer_id, document_id, payment_id, paid_at, amount_paid, payment_form,
    exchange_rate, itbis_retained, isr_retention_type, isr_retained, created_by
  ) values (
    v_payment.dealer_id, v_document_id, p_payment_id, v_payment.date,
    v_payment.amount, v_payment_form, v_foreign.exchange_rate, 0,
    v_foreign.isr_retention_type, v_foreign.isr_retained, v_payment.created_by
  );

  return jsonb_build_object('document_id', v_document_id, 'ncf', v_ncf);
end;
$$;

revoke all on function public.issue_b17_from_foreign_payment(uuid)
  from public, anon, authenticated;
grant execute on function public.issue_b17_from_foreign_payment(uuid)
  to service_role;

comment on table public.tax_period_balances is
  'IT-1 opening ITBIS credit balance by dealer and fiscal period.';
comment on table public.ecf_contingency_authorizations is
  'Documented DGII authorization allowing temporary NCF series B issuance after the dealer e-CF cutover date.';
comment on table public.ecf_adjustments is
  'E33 debit-note and E34 credit-note lifecycle linked to the original accepted E31/E32 invoice (DGII: tipo 33 = nota de débito, tipo 34 = nota de crédito).';
comment on table public.ecf_rfce_transmissions is
  'Signed RFCE submission and immediate DGII response for one eligible E32 invoice.';
comment on table public.fiscal_artifacts is
  'Immutable fiscal evidence retained for at least ten years.';
comment on table public.b17_sequences is
  'DGII-approved B17 ranges reserved atomically for reportable payments abroad.';
