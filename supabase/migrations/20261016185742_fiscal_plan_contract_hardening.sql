-- Fiscal contract hardening for the already deployed 20261016182137 schema.
-- Forward-only: preserve sequence positions and existing fiscal artifacts.

-- A B17 range is unusable until its DGII/OFV authorization evidence has been
-- uploaded to the dealer's private tax-documents folder. Existing ranges are
-- preserved but disabled because no evidence path can be proven retroactively.
alter table public.b17_sequences
  add column if not exists evidence_file_path text,
  alter column enabled set default false;

update public.b17_sequences
set enabled = false
where enabled and evidence_file_path is null;

alter table public.b17_sequences
  add constraint b17_sequences_enabled_evidence_check
  check (
    not enabled
    or (
      nullif(btrim(approval_reference), '') is not null
      and evidence_file_path is not null
      and evidence_file_path ~ ('^' || dealer_id::text || '/b17/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.]pdf$')
    )
  );

create or replace function public.enforce_b17_sequence_authorization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.enabled then
    if nullif(btrim(new.approval_reference), '') is null
       or new.evidence_file_path !~ ('^' || new.dealer_id::text || '/b17/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.]pdf$') then
      raise exception 'B17 requiere referencia DGII/OFV y evidencia privada del dealer.'
        using errcode = '23514';
    end if;
    if new.valid_until < (now() at time zone 'America/Santo_Domingo')::date then
      raise exception 'La autorización del rango B17 ya venció.' using errcode = '23514';
    end if;
    if not exists (
      select 1 from storage.buckets b
      join storage.objects o on o.bucket_id = b.id
      where b.id = 'tax-documents' and b.public = false and o.name = new.evidence_file_path
    ) then
      raise exception 'No existe el archivo de evidencia B17 en el bucket privado tax-documents.'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

create trigger b17_sequences_authorization_guard
  before insert or update of dealer_id, approval_reference, evidence_file_path, valid_until, enabled
  on public.b17_sequences
  for each row execute function public.enforce_b17_sequence_authorization();

comment on column public.b17_sequences.evidence_file_path is
  'Private tax-documents object path proving the DGII/OFV authorization; enabled ranges require <dealer_id>/b17/<uuid>.pdf.';

-- Once a B17 is issued, keep its source 609 evidence immutable. This avoids a
-- concurrent edit/delete detaching the authorization from the issued NCF.
create or replace function public.protect_b17_linked_609_record()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.supplier_tax_documents d
    where d.b17_payment_id = old.payment_id
  ) then
    raise exception 'El registro 609 está vinculado a un B17 emitido y es inmutable.'
      using errcode = '23514';
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger foreign_service_payments_b17_immutable
  before update or delete on public.foreign_service_payments
  for each row execute function public.protect_b17_linked_609_record();

create or replace function public.protect_b17_document_payment_link()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' and exists (
    select 1 from public.supplier_tax_documents d
    where d.id = old.document_id and d.b17_payment_id is not null
  ) then
    raise exception 'El vínculo de pago del comprobante B17 emitido es inmutable.'
      using errcode = '23514';
  elsif tg_op <> 'DELETE' and exists (
    select 1 from public.supplier_tax_documents d
    where d.id in (old.document_id, new.document_id) and d.b17_payment_id is not null
  ) then
    raise exception 'El vínculo de pago del comprobante B17 emitido es inmutable.'
      using errcode = '23514';
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create trigger supplier_tax_document_payments_b17_immutable
  before update or delete on public.supplier_tax_document_payments
  for each row execute function public.protect_b17_document_payment_link();

-- Record the financial effect of each accepted E33/E34 exactly once. A ledger
-- row is immutable and retained for at least ten years like the source document.
alter table public.ecf_adjustments
  add column if not exists reason text;

update public.ecf_adjustments
set reason = 'Legacy record; original reason was not retained.'
where reason is null or length(btrim(reason)) < 5;

alter table public.ecf_adjustments
  alter column reason set not null,
  add column if not exists applied_at timestamptz;

alter table public.ecf_adjustments
  drop constraint if exists ecf_adjustments_reason_check;
alter table public.ecf_adjustments
  add constraint ecf_adjustments_reason_check
    check (length(btrim(reason)) between 5 and 1000) not valid;

alter table public.receivables
  add constraint receivables_id_dealer_unique unique (id, dealer_id);

create table public.ecf_adjustment_ledger (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  adjustment_id uuid not null unique,
  original_invoice_id uuid not null,
  receivable_id uuid,
  direction text not null check (direction in ('debit', 'credit', 'memo')),
  amount numeric(14, 2) not null check (amount >= 0),
  currency public.currency not null,
  balance_before numeric(14, 2) not null check (balance_before >= 0),
  balance_after numeric(14, 2) not null check (balance_after >= 0),
  created_at timestamptz not null default now(),
  retain_until date not null default (current_date + interval '10 years')::date,
  unique (id, dealer_id),
  foreign key (adjustment_id, dealer_id)
    references public.ecf_adjustments (id, dealer_id) on delete restrict,
  foreign key (original_invoice_id, dealer_id)
    references public.invoices (id, dealer_id) on delete restrict,
  foreign key (receivable_id, dealer_id)
    references public.receivables (id, dealer_id) on delete restrict,
  check (
    (direction = 'debit' and abs(balance_after - (balance_before + amount)) <= 0.01)
    or (direction = 'credit' and abs(balance_after - (balance_before - amount)) <= 0.01)
    or (direction = 'memo' and amount = 0 and balance_after = balance_before)
  ),
  check (retain_until >= (created_at::date + interval '10 years')::date)
);

create index ecf_adjustment_ledger_dealer_created_idx
  on public.ecf_adjustment_ledger (dealer_id, created_at desc);

alter table public.ecf_adjustment_ledger enable row level security;
revoke all on public.ecf_adjustment_ledger from anon, authenticated;
grant select on public.ecf_adjustment_ledger to authenticated;
grant all on public.ecf_adjustment_ledger to service_role;

create policy ecf_adjustment_ledger_select on public.ecf_adjustment_ledger
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance'])))
    or (select public.is_superadmin())
  );

create or replace function public.protect_immutable_ecf_adjustment_ledger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if current_date < old.retain_until then
      raise exception 'El movimiento fiscal debe conservarse hasta %.', old.retain_until
        using errcode = '23514';
    end if;
    return old;
  end if;
  if new.retain_until < old.retain_until
     or (to_jsonb(new) - 'retain_until') is distinct from (to_jsonb(old) - 'retain_until') then
    raise exception 'El movimiento contable e-CF es inmutable y no puede acortar su retención.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger ecf_adjustment_ledger_immutable
  before update or delete on public.ecf_adjustment_ledger
  for each row execute function public.protect_immutable_ecf_adjustment_ledger();

create trigger ecf_adjustment_ledger_retention
  before update or delete on public.ecf_adjustment_ledger
  for each row execute function public.protect_fiscal_retention_period();

-- Persist independently verifiable hashes for signed XML, QR payloads, and
-- response bodies. Existing bytes are hashed without dropping prior artifacts.
alter table public.ecf_transmissions
  add column if not exists qr_sha256 text,
  add column if not exists response_sha256 text;

alter table public.ecf_adjustments
  add column if not exists signed_xml_sha256 text,
  add column if not exists qr_sha256 text,
  add column if not exists response_received_at timestamptz,
  add column if not exists response_sha256 text;

alter table public.ecf_rfce_transmissions
  add column if not exists response_received_at timestamptz,
  add column if not exists response_sha256 text;

update public.ecf_transmissions
set content_sha256 = coalesce(
      content_sha256,
      encode(extensions.digest(convert_to(signed_xml, 'UTF8'), 'sha256'), 'hex')
    ),
    qr_sha256 = coalesce(
      qr_sha256,
      case when qr_url is not null then encode(extensions.digest(convert_to(qr_url, 'UTF8'), 'sha256'), 'hex') end
    )
where signed_xml is not null or qr_url is not null;

update public.ecf_adjustments
set signed_xml_sha256 = coalesce(
      signed_xml_sha256,
      case when signed_xml is not null then encode(extensions.digest(convert_to(signed_xml, 'UTF8'), 'sha256'), 'hex') end
    ),
    qr_sha256 = coalesce(
      qr_sha256,
      case when qr_url is not null then encode(extensions.digest(convert_to(qr_url, 'UTF8'), 'sha256'), 'hex') end
    )
where signed_xml is not null or qr_url is not null;

update public.ecf_rfce_transmissions
set sha256 = coalesce(
      sha256,
      case when signed_xml is not null then encode(extensions.digest(convert_to(signed_xml, 'UTF8'), 'sha256'), 'hex') end
    )
where signed_xml is not null;

alter table public.ecf_transmissions
  drop constraint if exists ecf_transmissions_status_check;

update public.ecf_transmissions
set status = 'accepted_conditional'
where status = 'conditional';

alter table public.ecf_transmissions
  add constraint ecf_transmissions_status_check
    check (status in ('pending', 'signed', 'sent', 'not_sent', 'unknown', 'accepted', 'accepted_conditional', 'rejected', 'error'));

alter table public.ecf_adjustments
  drop constraint if exists ecf_adjustments_status_check;

update public.ecf_adjustments
set status = 'accepted_conditional'
where status = 'conditional';

alter table public.ecf_adjustments
  add constraint ecf_adjustments_status_check
    check (status in ('draft', 'pending', 'signed', 'sent', 'not_sent', 'unknown', 'accepted', 'accepted_conditional', 'rejected', 'error', 'cancelled'));

alter table public.ecf_transmissions
  add constraint ecf_transmissions_qr_sha256_check
    check (qr_sha256 is null or qr_sha256 ~ '^[a-f0-9]{64}$') not valid,
  add constraint ecf_transmissions_response_sha256_check
    check (response_sha256 is null or response_sha256 ~ '^[a-f0-9]{64}$') not valid,
  add constraint ecf_transmissions_signed_hash_pair_check
    check (signed_xml is null or content_sha256 is not null) not valid,
  add constraint ecf_transmissions_qr_hash_pair_check
    check (qr_url is null or qr_sha256 is not null) not valid;

alter table public.ecf_adjustments
  add constraint ecf_adjustments_signed_hash_check
    check (signed_xml is null or signed_xml_sha256 is not null) not valid,
  add constraint ecf_adjustments_signed_sha256_check
    check (signed_xml_sha256 is null or signed_xml_sha256 ~ '^[a-f0-9]{64}$') not valid,
  add constraint ecf_adjustments_qr_sha256_check
    check (qr_sha256 is null or qr_sha256 ~ '^[a-f0-9]{64}$') not valid,
  add constraint ecf_adjustments_qr_hash_pair_check
    check (qr_url is null or qr_sha256 is not null) not valid,
  add constraint ecf_adjustments_response_sha256_check
    check (response_sha256 is null or response_sha256 ~ '^[a-f0-9]{64}$') not valid;

alter table public.ecf_rfce_transmissions
  drop constraint if exists ecf_rfce_transmissions_status_check;

update public.ecf_rfce_transmissions
set status = 'accepted_conditional'
where status = 'conditional';

alter table public.ecf_rfce_transmissions
  add constraint ecf_rfce_transmissions_status_check
    check (status in ('pending', 'signed', 'sent', 'not_sent', 'unknown', 'accepted', 'accepted_conditional', 'rejected', 'error')),
  add constraint ecf_rfce_transmissions_signed_hash_pair_check
    check (signed_xml is null or sha256 is not null) not valid,
  add constraint ecf_rfce_transmissions_response_sha256_check
    check (response_sha256 is null or response_sha256 ~ '^[a-f0-9]{64}$') not valid;

create or replace function public.enforce_ecf_received_response()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_response_changed boolean;
  v_final_transition boolean;
begin
  if tg_op = 'INSERT' then
    v_response_changed := true;
    v_final_transition := true;
  else
    v_response_changed := row(new.dgii_response, new.response_received_at, new.response_sha256)
      is distinct from row(old.dgii_response, old.response_received_at, old.response_sha256);
    v_final_transition := new.status is distinct from old.status;
  end if;

  if v_response_changed then
    if new.dgii_response is null then
      if new.response_received_at is not null or new.response_sha256 is not null then
        raise exception 'A response timestamp/hash requires a received DGII response body.'
          using errcode = '23514';
      end if;
    elsif new.response_received_at is null
       or new.response_sha256 is null
       or new.response_sha256 !~ '^[a-f0-9]{64}$' then
      raise exception 'A received DGII response body requires its real timestamp and canonical SHA-256.'
        using errcode = '23514';
    end if;
  end if;

  if new.status in ('accepted', 'accepted_conditional', 'rejected')
     and (tg_op = 'INSERT' or v_final_transition or v_response_changed)
     and (new.dgii_response is null or new.response_received_at is null or new.response_sha256 is null) then
    raise exception 'A final DGII status requires an archived response body.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger ecf_transmissions_received_response_guard
  before insert or update on public.ecf_transmissions
  for each row execute function public.enforce_ecf_received_response();
create trigger ecf_adjustments_received_response_guard
  before insert or update on public.ecf_adjustments
  for each row execute function public.enforce_ecf_received_response();
create trigger ecf_rfce_transmissions_received_response_guard
  before insert or update on public.ecf_rfce_transmissions
  for each row execute function public.enforce_ecf_received_response();

create or replace function public.protect_signed_ecf_content()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_key text;
  v_signed_fields text[] := array[
    'encf', 'signed_xml', 'content_sha256', 'signed_xml_sha256', 'sha256',
    'security_code', 'qr_url', 'qr_sha256'
  ];
begin
  foreach v_key in array v_signed_fields loop
    if to_jsonb(old) -> v_key is not null
       and (to_jsonb(new) -> v_key) is distinct from (to_jsonb(old) -> v_key) then
      raise exception 'El e-CF firmado y sus datos QR son inmutables.'
        using errcode = '23514';
    end if;
  end loop;
  return new;
end;
$$;

create trigger ecf_transmissions_signed_content_immutable
  before update on public.ecf_transmissions
  for each row execute function public.protect_signed_ecf_content();
create trigger ecf_adjustments_signed_content_immutable
  before update on public.ecf_adjustments
  for each row execute function public.protect_signed_ecf_content();
create trigger ecf_rfce_transmissions_signed_content_immutable
  before update on public.ecf_rfce_transmissions
  for each row execute function public.protect_signed_ecf_content();

alter table public.fiscal_artifacts
  drop constraint if exists fiscal_artifacts_dealer_type_source_unique;

create unique index fiscal_artifacts_single_non_response_idx
  on public.fiscal_artifacts (dealer_id, artifact_type, source_table, source_id)
  where artifact_type <> 'dgii_response';

create index fiscal_artifacts_response_history_idx
  on public.fiscal_artifacts (dealer_id, source_table, source_id, issued_at desc)
  where artifact_type = 'dgii_response';

create or replace function public.enforce_ecf_contingency_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.revoked_at is not null then
    return new;
  end if;

  if nullif(btrim(new.reference), '') is null
     or length(btrim(new.reason)) < 5
     or new.valid_until < new.valid_from
     or new.document_path !~ ('^' || new.dealer_id::text || '/ecf-contingencies/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.]pdf$')
     or not exists (
       select 1
       from storage.buckets b
       join storage.objects o on o.bucket_id = b.id
       where b.id = 'tax-documents' and b.public = false and o.name = new.document_path
     ) then
    raise exception 'La contingencia requiere referencia, fechas coherentes y evidencia PDF privada del mismo dealer.'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create trigger ecf_contingency_evidence_guard
  before insert or update of dealer_id, reference, reason, valid_from, valid_until, document_path, revoked_at
  on public.ecf_contingency_authorizations
  for each row execute function public.enforce_ecf_contingency_evidence();

create or replace function public.enforce_ecf_mandatory_cutover()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_mandatory_at date;
  v_local_date date := (now() at time zone 'America/Santo_Domingo')::date;
  v_effective_date date;
begin
  if left(coalesce(new.ncf, ''), 1) <> 'B' then
    return new;
  end if;

  select d.ecf_mandatory_at
    into v_mandatory_at
  from public.dealers d
  where d.id = new.dealer_id;

  v_effective_date := greatest(new.issue_date, v_local_date);

  if v_mandatory_at is not null
     and v_effective_date >= v_mandatory_at
     and not exists (
       select 1
       from public.ecf_contingency_authorizations c
       join storage.buckets b on b.id = 'tax-documents' and b.public = false
       join storage.objects o on o.bucket_id = b.id and o.name = c.document_path
       where c.dealer_id = new.dealer_id
         and c.revoked_at is null
         and nullif(btrim(c.reference), '') is not null
         and length(btrim(c.reason)) >= 5
         and c.document_path ~ ('^' || new.dealer_id::text || '/ecf-contingencies/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.]pdf$')
         and v_effective_date between c.valid_from and c.valid_until
     ) then
    raise exception 'La emisión NCF serie B está bloqueada desde % sin contingencia DGII vigente y documentada.', v_mandatory_at
      using errcode = '23514';
  end if;

  return new;
end;
$$;

comment on column public.ecf_transmissions.content_sha256 is
  'SHA-256 of the exact signed e-CF XML stored in signed_xml.';
comment on column public.ecf_transmissions.qr_sha256 is
  'SHA-256 of the exact DGII QR URL/payload stored in qr_url.';
comment on column public.ecf_transmissions.response_sha256 is
  'SHA-256 of the canonical DGII response JSON payload; set only with a received body and response_received_at.';
comment on column public.ecf_adjustments.signed_xml_sha256 is
  'SHA-256 of the exact signed E33/E34 XML stored in signed_xml.';
comment on column public.ecf_adjustments.qr_sha256 is
  'SHA-256 of the exact DGII QR URL/payload stored in qr_url.';
comment on column public.ecf_adjustments.response_sha256 is
  'SHA-256 of the canonical DGII response JSON payload; set only with a received body and response_received_at.';
comment on column public.ecf_rfce_transmissions.response_sha256 is
  'SHA-256 of the canonical DGII RFCE response JSON payload; set only with a received body and response_received_at.';

-- RFCE is sent only for an already signed E32 below RD$250K. The complete E32
-- must remain unsigned to DGII (no track_id/full transmission), while the RFCE
-- itself owns the separate response lifecycle.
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
      and t.status in ('pending', 'signed')
      and t.signed_xml is not null
      and t.content_sha256 is not null
      and t.track_id is null
  ) then
    raise exception 'El E32 debe estar firmado y archivado sin transmisión completa antes del RFCE.'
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

-- Reserve E34 against the actual unpaid CxC balance only. In-flight credits
-- reserve their amount so duplicate/concurrent E34 submissions cannot exceed it.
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
  v_receivable public.receivables%rowtype;
  v_encf text;
  v_expires_at date;
  v_pending_balance numeric(14, 2);
  v_reserved_balance numeric(14, 2);
  v_receivable_count integer;
  v_available_balance numeric(14, 2);
  v_result public.ecf_adjustments%rowtype;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server fiscal flow may reserve e-CF adjustments.' using errcode = '42501';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(coalesce(p_dealer_id::text, '') || ':' || coalesce(p_idempotency_key, ''), 0)
  );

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
  if not found or left(v_invoice.ncf, 3) not in ('E31', 'E32') or v_invoice.order_id is null then
    raise exception 'The original invoice must be an E31/E32 linked to a sale order.' using errcode = '23514';
  end if;
  if not (
    exists (
      select 1 from public.ecf_transmissions t
      where t.invoice_id = v_invoice.id and t.dealer_id = p_dealer_id
        and t.status in ('accepted', 'accepted_conditional')
        and t.dgii_response is not null and t.response_received_at is not null
        and t.response_sha256 is not null
    )
    or (
      left(v_invoice.ncf, 3) = 'E32'
      and exists (
        select 1 from public.ecf_rfce_transmissions r
        where r.invoice_id = v_invoice.id and r.dealer_id = p_dealer_id
          and r.status in ('accepted', 'accepted_conditional')
          and r.dgii_response is not null and r.response_received_at is not null
          and r.response_sha256 is not null
      )
    )
  ) then
    raise exception 'The original E31/E32 has no verified DGII acceptance response.' using errcode = '23514';
  end if;
  if p_currency is distinct from v_invoice.currency then
    raise exception 'Adjustment currency must match the original invoice.' using errcode = '23514';
  end if;

  if p_ecf_type = 'E34' then
    select count(*) into v_receivable_count
    from public.receivables r
    where r.sale_order_id = v_invoice.order_id and r.dealer_id = p_dealer_id;
    if v_receivable_count > 1 then
      raise exception 'Multiple CxC rows exist for the invoice; credit adjustment needs manual review.'
        using errcode = '23514';
    end if;
    for v_receivable in
      select * from public.receivables r
      where r.sale_order_id = v_invoice.order_id and r.dealer_id = p_dealer_id
      for update
    loop
      null;
    end loop;
    select coalesce(sum(greatest(r.total - coalesce(paid.amount, 0), 0)), 0)
      into v_pending_balance
    from public.receivables r
    left join lateral (
      select sum(p.amount + p.itbis_retained) filter (where p.record_status = 'active') as amount
      from public.payments p
      where p.receivable_id = r.id and p.dealer_id = r.dealer_id
    ) paid on true
    where r.sale_order_id = v_invoice.order_id and r.dealer_id = p_dealer_id;
    select coalesce(sum(a.total), 0)
      into v_reserved_balance
    from public.ecf_adjustments a
    where a.dealer_id = p_dealer_id and a.original_invoice_id = v_invoice.id
      and a.ecf_type = 'E34' and a.applied_at is null
      and a.status in ('pending', 'signed', 'sent', 'unknown', 'accepted', 'accepted_conditional');
    v_available_balance := greatest(v_pending_balance - v_reserved_balance, 0);
  else
    v_pending_balance := 0;
    v_available_balance := 0;
  end if;

  if p_ecf_type = 'E34' and p_total > v_available_balance + 0.01 then
    raise exception 'A credit note cannot exceed the actual unreserved CxC balance.' using errcode = '23514';
  end if;
  if p_ecf_type = 'E34' and p_modification_code = '1'
     and abs(p_total - v_available_balance) > 0.01 then
    raise exception 'A cancellation credit note must equal the unreserved CxC balance.' using errcode = '23514';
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
  v_invoice public.invoices%rowtype;
  v_receivable public.receivables%rowtype;
  v_amortization public.amortizations%rowtype;
  v_ledger public.ecf_adjustment_ledger%rowtype;
  v_receivable_count integer;
  v_paid numeric(14, 2);
  v_balance_before numeric(14, 2) := 0;
  v_balance_after numeric(14, 2) := 0;
  v_credit_remaining numeric(14, 2) := 0;
  v_unpaid numeric(14, 2);
  v_credit numeric(14, 2);
  v_new_amount numeric(14, 2);
  v_direction text;
  v_receivable_id uuid;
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
  select * into v_ledger
  from public.ecf_adjustment_ledger l
  where l.adjustment_id = p_adjustment_id and l.dealer_id = p_dealer_id;
  if v_adjustment.applied_at is not null then
    if not found then
      raise exception 'Applied e-CF adjustment is missing its immutable ledger entry.' using errcode = '23514';
    end if;
    return v_adjustment;
  end if;
  if found then
    raise exception 'Ledger exists without applied_at; manual fiscal reconciliation is required.' using errcode = '23514';
  end if;
  if v_adjustment.status not in ('accepted', 'accepted_conditional')
     or v_adjustment.dgii_response is null
     or v_adjustment.response_received_at is null
     or v_adjustment.response_sha256 is null then
    raise exception 'Only a verified DGII-accepted e-CF adjustment can be applied.' using errcode = '23514';
  end if;

  select * into v_invoice
  from public.invoices i
  where i.id = v_adjustment.original_invoice_id and i.dealer_id = p_dealer_id
  for share;
  if not found or v_invoice.order_id is null then
    raise exception 'The original sale order for the accepted adjustment is unavailable.' using errcode = '23514';
  end if;

  if v_adjustment.total = 0 then
    v_direction := 'memo';
    v_balance_before := 0;
    v_balance_after := 0;
  elsif v_adjustment.ecf_type = 'E33' then
    select count(*) into v_receivable_count
    from public.receivables r
    where r.sale_order_id = v_invoice.order_id and r.dealer_id = p_dealer_id;
    if v_receivable_count > 1 then
      raise exception 'Multiple CxC rows exist for the invoice; debit adjustment needs manual review.'
        using errcode = '23514';
    end if;
    select * into v_receivable
    from public.receivables r
    where r.sale_order_id = v_invoice.order_id and r.dealer_id = p_dealer_id
    for update;
    if found then
      v_receivable_id := v_receivable.id;
      select coalesce(sum(p.amount + p.itbis_retained) filter (where p.record_status = 'active'), 0)
        into v_paid
      from public.payments p
      where p.receivable_id = v_receivable.id and p.dealer_id = p_dealer_id;
      v_balance_before := greatest(v_receivable.total - v_paid, 0);
      update public.receivables
      set principal = principal + v_adjustment.total,
          total = total + v_adjustment.total,
          status = 'active',
          next_due_date = least(coalesce(next_due_date, current_date), current_date)
      where id = v_receivable.id and dealer_id = p_dealer_id;
    else
      insert into public.receivables (
        dealer_id, sale_order_id, customer_id, description, principal, interest,
        total, currency, status, start_date, term_months, next_due_date
      ) values (
        p_dealer_id, v_invoice.order_id, v_invoice.customer_id,
        'Saldo por nota débito ' || coalesce(v_adjustment.encf, v_invoice.invoice_no),
        v_adjustment.total, 0, v_adjustment.total, v_adjustment.currency,
        'active', current_date, 0, current_date
      ) returning * into v_receivable;
      v_receivable_id := v_receivable.id;
      v_balance_before := 0;
    end if;
    insert into public.amortizations (
      dealer_id, receivable_id, due_date, amount, currency, paid_amount, status
    ) values (
      p_dealer_id, v_receivable_id, current_date, v_adjustment.total,
      v_adjustment.currency, 0, 'pending'
    );
    v_direction := 'debit';
    v_balance_after := v_balance_before + v_adjustment.total;
  else
    select count(*) into v_receivable_count
    from public.receivables r
    where r.sale_order_id = v_invoice.order_id and r.dealer_id = p_dealer_id;
    if v_receivable_count <> 1 then
      raise exception 'E34 requires exactly one linked CxC balance; no customer credit/refund flow exists for settled cash invoices.'
        using errcode = '23514';
    end if;
    select * into v_receivable
    from public.receivables r
    where r.sale_order_id = v_invoice.order_id and r.dealer_id = p_dealer_id
    for update;
    select coalesce(sum(p.amount + p.itbis_retained) filter (where p.record_status = 'active'), 0)
      into v_paid
    from public.payments p
    where p.receivable_id = v_receivable.id and p.dealer_id = p_dealer_id;
    v_balance_before := greatest(v_receivable.total - v_paid, 0);
    if v_adjustment.total > v_balance_before + 0.01 then
      raise exception 'E34 exceeds the current unpaid CxC balance.' using errcode = '23514';
    end if;
    v_credit_remaining := v_adjustment.total;
    for v_amortization in
      select * from public.amortizations a
      where a.receivable_id = v_receivable.id and a.dealer_id = p_dealer_id
        and a.status not in ('paid', 'adjusted') and a.amount > a.paid_amount
      order by a.due_date desc, a.created_at desc, a.id desc
      for update
    loop
      exit when v_credit_remaining <= 0.005;
      v_unpaid := greatest(v_amortization.amount - v_amortization.paid_amount, 0);
      v_credit := least(v_unpaid, v_credit_remaining);
      v_new_amount := v_amortization.amount - v_credit;
      update public.amortizations
      set amount = v_new_amount,
          status = case when v_new_amount - v_amortization.paid_amount <= 0.005 then 'adjusted' else v_amortization.status end
      where id = v_amortization.id and dealer_id = p_dealer_id;
      v_credit_remaining := v_credit_remaining - v_credit;
    end loop;
    if v_credit_remaining > 0.01 then
      raise exception 'E34 amount could not be allocated across pending installments.' using errcode = '23514';
    end if;
    update public.receivables
    set principal = greatest(principal - v_adjustment.total, 0),
        total = greatest(total - v_adjustment.total, 0),
        status = case when greatest(total - v_adjustment.total - v_paid, 0) <= 0.01 then 'cancelled'::public.receivable_status else 'active'::public.receivable_status end,
        next_due_date = case
          when greatest(total - v_adjustment.total - v_paid, 0) <= 0.01 then null
          else (select min(a.due_date) from public.amortizations a
                where a.receivable_id = v_receivable.id and a.dealer_id = p_dealer_id
                  and a.status not in ('paid', 'adjusted'))
        end
    where id = v_receivable.id and dealer_id = p_dealer_id;
    v_receivable_id := v_receivable.id;
    v_direction := 'credit';
    v_balance_after := greatest(v_balance_before - v_adjustment.total, 0);
  end if;

  insert into public.ecf_adjustment_ledger (
    dealer_id, adjustment_id, original_invoice_id, receivable_id,
    direction, amount, currency, balance_before, balance_after
  ) values (
    p_dealer_id, p_adjustment_id, v_adjustment.original_invoice_id,
    v_receivable_id, v_direction, v_adjustment.total, v_adjustment.currency,
    v_balance_before, v_balance_after
  ) returning * into v_ledger;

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

-- Keep receipts from collecting amounts already reserved by a pending E34 and
-- make an adjusted installment non-payable without inventing a payment row.
create or replace function public.record_receivable_payment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payment_id uuid,
  p_receivable_id uuid,
  p_amortization_id uuid,
  p_amount numeric,
  p_itbis_retained numeric,
  p_method text,
  p_payment_date date,
  p_note text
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
  v_receivable public.receivables%rowtype;
  v_amortization public.amortizations%rowtype;
  v_existing_payment public.payments%rowtype;
  v_applied numeric(14, 2);
  v_pending integer;
  v_settled boolean;
  v_schedule_balance numeric(14, 2);
  v_reserved_credit numeric(14, 2);
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server receipt flow may record customer payments' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_payment_id is null or p_receivable_id is null
    or p_amount is null or p_amount <= 0
    or p_itbis_retained is null or p_itbis_retained < 0
    or p_payment_date is null
    or p_method is null or p_method not in ('cash', 'transfer', 'card', 'check', 'other')
  then
    raise exception 'Invalid customer receipt details' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('receivable-payment:' || p_payment_id::text, 0)
  );

  select p.dealer_id, p.role::text, p.is_active
  into v_actor_dealer, v_actor_role, v_actor_active
  from public.profiles p where p.id = p_actor_id;
  if v_actor_dealer is distinct from p_dealer_id or v_actor_active is distinct from true
    or v_actor_role not in ('owner', 'admin', 'manager', 'finance') then
    raise exception 'Actor cannot record a customer receipt for this dealer' using errcode = '42501';
  end if;

  select * into v_existing_payment from public.payments p where p.id = p_payment_id;
  if found then
    if v_existing_payment.dealer_id is distinct from p_dealer_id
      or v_existing_payment.receivable_id is distinct from p_receivable_id
      or v_existing_payment.amount is distinct from p_amount
      or v_existing_payment.itbis_retained is distinct from p_itbis_retained
      or v_existing_payment.date is distinct from p_payment_date
      or v_existing_payment.method is distinct from p_method
      or v_existing_payment.note is distinct from p_note
      or v_existing_payment.record_status <> 'active' then
      raise exception 'Payment idempotency key is already associated with different or voided data' using errcode = '23505';
    end if;
    return p_payment_id;
  end if;

  select * into v_receivable from public.receivables r
  where r.id = p_receivable_id and r.dealer_id = p_dealer_id for update;
  if not found or v_receivable.status <> 'active' then
    raise exception 'Receivable is not active for this dealer' using errcode = 'P0002';
  end if;

  if p_amortization_id is not null then
    select * into v_amortization from public.amortizations a
    where a.id = p_amortization_id and a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id
    for update;
  else
    select * into v_amortization from public.amortizations a
    where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id
      and a.status in ('pending', 'overdue')
    order by a.due_date, a.created_at limit 1 for update;
  end if;
  if not found or v_amortization.status not in ('pending', 'overdue') then
    raise exception 'There is no payable installment for this receivable' using errcode = 'P0002';
  end if;

  v_applied := p_amount + p_itbis_retained;
  if v_amortization.paid_amount + v_applied > v_amortization.amount + 0.005 then
    raise exception 'Receipt exceeds the pending installment balance' using errcode = '23514';
  end if;
  select coalesce(sum(greatest(a.amount - a.paid_amount, 0)), 0)
    into v_schedule_balance
  from public.amortizations a
  where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id
    and a.status not in ('paid', 'adjusted');
  select coalesce(sum(e.total), 0) into v_reserved_credit
  from public.ecf_adjustments e
  join public.invoices i on i.id = e.original_invoice_id and i.dealer_id = e.dealer_id
  where e.dealer_id = p_dealer_id and i.order_id = v_receivable.sale_order_id
    and e.ecf_type = 'E34' and e.applied_at is null
    and e.status in ('pending', 'signed', 'sent', 'unknown', 'accepted', 'accepted_conditional');
  if v_applied > greatest(v_schedule_balance - v_reserved_credit, 0) + 0.005 then
    raise exception 'A pending E34 credit reserves part of this invoice balance.' using errcode = '23514';
  end if;

  insert into public.payments (id, dealer_id, receivable_id, amount, itbis_retained, currency, method, date, note, created_by)
  values (p_payment_id, p_dealer_id, p_receivable_id, p_amount, p_itbis_retained, v_receivable.currency, p_method, p_payment_date, p_note, p_actor_id);

  v_settled := v_amortization.paid_amount + v_applied >= v_amortization.amount - 0.005;
  update public.amortizations
  set paid_amount = v_amortization.paid_amount + v_applied,
      itbis_retained = v_amortization.itbis_retained + p_itbis_retained,
      status = case when v_settled then 'paid' else 'pending' end,
      paid_at = case when v_settled then now() else null end
  where id = v_amortization.id and dealer_id = p_dealer_id;

  select count(*) into v_pending from public.amortizations a
  where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id
    and a.status not in ('paid', 'adjusted');
  if v_pending = 0 then
    update public.receivables set status = 'paid', next_due_date = null
    where id = p_receivable_id and dealer_id = p_dealer_id;
  else
    update public.receivables
    set next_due_date = (
      select min(a.due_date) from public.amortizations a
      where a.receivable_id = p_receivable_id and a.dealer_id = p_dealer_id
        and a.status not in ('paid', 'adjusted')
    )
    where id = p_receivable_id and dealer_id = p_dealer_id;
  end if;
  return p_payment_id;
end;
$$;

revoke all on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text)
  from public, anon, authenticated;
grant execute on function public.record_receivable_payment(uuid, uuid, uuid, uuid, uuid, numeric, numeric, text, date, text)
  to service_role;

-- B17 emission is still atomic/idempotent, with server-side evidence and local
-- date validation repeated at allocation time.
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
  v_local_date date := (now() at time zone 'America/Santo_Domingo')::date;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Only the server fiscal flow may issue B17 documents.' using errcode = '42501';
  end if;

  select * into v_payment from public.payments p
  where p.id = p_payment_id for update;
  if not found or v_payment.record_status <> 'active' or v_payment.payable_id is null then
    raise exception 'Active supplier payment not found.' using errcode = 'P0002';
  end if;

  select * into v_existing from public.supplier_tax_documents d
  where d.b17_payment_id = p_payment_id;
  if found then
    return jsonb_build_object('document_id', v_existing.id, 'ncf', v_existing.ncf);
  end if;
  if exists (select 1 from public.supplier_tax_document_payments e where e.payment_id = p_payment_id) then
    raise exception 'The payment is already linked to another fiscal document.' using errcode = '23505';
  end if;

  select * into v_payable from public.payables p
  where p.id = v_payment.payable_id and p.dealer_id = v_payment.dealer_id for share;
  if not found or not v_payable.is_609_reportable or v_payable.supplier_id is null then
    raise exception 'The payable is not classified as a reportable foreign service.' using errcode = '23514';
  end if;
  select * into v_supplier from public.suppliers s
  where s.id = v_payable.supplier_id and s.dealer_id = v_payment.dealer_id for share;
  if not found or not v_supplier.is_foreign then
    raise exception 'B17 requires a non-resident supplier.' using errcode = '23514';
  end if;
  select * into v_foreign from public.foreign_service_payments f
  where f.payment_id = p_payment_id and f.dealer_id = v_payment.dealer_id for update;
  if not found then
    raise exception 'Create the linked 609 foreign-service record before issuing B17.' using errcode = '23514';
  end if;
  if v_foreign.isr_retained > 0 and v_foreign.isr_retention_type is null then
    raise exception 'ISR retention type is required before issuing B17.' using errcode = '23514';
  end if;

  select * into v_sequence from public.b17_sequences s
  where s.dealer_id = v_payment.dealer_id and s.enabled for update;
  if not found then
    raise exception 'No approved B17 range with evidence is enabled for this dealer.' using errcode = 'P0002';
  end if;
  if nullif(btrim(v_sequence.approval_reference), '') is null
     or v_sequence.evidence_file_path !~ ('^' || v_sequence.dealer_id::text || '/b17/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}[.]pdf$')
     or not exists (
       select 1 from storage.buckets b
       join storage.objects o on o.bucket_id = b.id
       where b.id = 'tax-documents' and b.public = false and o.name = v_sequence.evidence_file_path
     ) then
    raise exception 'B17 authorization evidence is missing or invalid.' using errcode = '23514';
  end if;
  if v_sequence.valid_until < v_payment.date or v_sequence.valid_until < v_local_date then
    raise exception 'The approved B17 range expired on %.', v_sequence.valid_until using errcode = '23514';
  end if;
  if v_sequence.current >= v_sequence.range_end then
    raise exception 'The approved B17 range is exhausted.' using errcode = '22003';
  end if;

  v_sequence.current := greatest(v_sequence.current + 1, v_sequence.range_start);
  update public.b17_sequences set current = v_sequence.current where id = v_sequence.id;
  v_ncf := 'B17' || lpad(v_sequence.current::text, 8, '0');
  v_payment_form := case v_payment.method
    when 'cash' then 1 when 'transfer' then 2 when 'card' then 3
    when 'credit' then 4 when 'barter' then 5 when 'credit_note' then 6 else 7
  end;

  insert into public.supplier_tax_documents (
    id, dealer_id, supplier_id, supplier_name, ncf, ecf_status,
    source_file_path, source_mime, issue_date, expense_type, currency,
    exchange_rate, amount_services, default_payment_form, created_by, b17_payment_id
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

comment on table public.ecf_adjustment_ledger is
  'Immutable idempotent CxC effect ledger for DGII-accepted E33/E34 adjustments.';
