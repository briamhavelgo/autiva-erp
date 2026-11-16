-- Versioned F-01/F-02 sale fee policy lifecycle and transactional enforcement.

alter table public.dealer_sale_fee_policy_versions
  add column activated_at timestamptz,
  add column superseded_at timestamptz,
  add column approver_name text,
  add column approver_function text,
  add column approval_date date,
  add column evidence_reference text,
  add column evidence_file_path text,
  add column activated_by uuid references public.profiles (id) on delete restrict;

alter table public.dealer_sale_fee_policy_versions
  drop constraint dealer_sale_fee_policy_versions_status_check,
  drop constraint dealer_sale_fee_policy_versions_rules_check;

alter table public.dealer_sale_fee_policy_versions
  add constraint dealer_sale_fee_policy_versions_status_check
    check (status in ('draft', 'active', 'superseded')),
  add constraint dealer_sale_fee_policy_versions_rules_check
    check (
      jsonb_typeof(rules) = 'object'
      and rules ->> 'schema_version' in ('1', '2')
      and (
        rules ->> 'schema_version' = '1'
        or jsonb_typeof(rules -> 'origin_rules') = 'object'
      )
    ),
  add constraint dealer_sale_fee_policy_versions_lifecycle_check
    check (
      (
        status = 'draft'
        and activated_at is null
        and superseded_at is null
        and approver_name is null
        and approver_function is null
        and approval_date is null
        and evidence_reference is null
        and evidence_file_path is null
        and activated_by is null
      )
      or (
        status = 'active'
        and activated_at is not null
        and superseded_at is null
        and nullif(btrim(approver_name), '') is not null
        and nullif(btrim(approver_function), '') is not null
        and approval_date is not null
        and nullif(btrim(evidence_reference), '') is not null
        and nullif(btrim(evidence_file_path), '') is not null
        and activated_by is not null
      )
      or (
        status = 'superseded'
        and activated_at is not null
        and superseded_at >= activated_at
        and nullif(btrim(approver_name), '') is not null
        and nullif(btrim(approver_function), '') is not null
        and approval_date is not null
        and nullif(btrim(evidence_reference), '') is not null
        and nullif(btrim(evidence_file_path), '') is not null
        and activated_by is not null
      )
    );

create unique index dealer_sale_fee_policy_versions_one_active_per_dealer_idx
  on public.dealer_sale_fee_policy_versions (dealer_id)
  where status = 'active';

create table public.purchase_order_support_documents (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  purchase_order_id uuid not null,
  support_type text not null check (support_type in ('dealer_invoice', 'purchase_agreement', 'other')),
  reference text,
  source_file_path text not null check (nullif(btrim(source_file_path), '') is not null),
  source_mime text not null check (
    source_mime in ('application/pdf', 'application/xml', 'text/xml', 'image/jpeg', 'image/png')
  ),
  status text not null default 'active' check (status in ('active', 'voided')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  void_reason text,
  voided_at timestamptz,
  voided_by uuid references public.profiles (id) on delete set null,
  constraint purchase_order_support_documents_same_dealer_order_fkey
    foreign key (purchase_order_id, dealer_id)
    references public.purchase_orders (id, dealer_id) on delete restrict,
  constraint purchase_order_support_documents_void_check check (
    (status = 'active' and void_reason is null and voided_at is null and voided_by is null)
    or (
      status = 'voided'
      and nullif(btrim(void_reason), '') is not null
      and voided_at is not null
      and voided_by is not null
    )
  )
);

create index purchase_order_support_documents_order_status_idx
  on public.purchase_order_support_documents (dealer_id, purchase_order_id, status);

alter table public.purchase_order_support_documents enable row level security;
revoke all on public.purchase_order_support_documents from public, anon, authenticated, service_role;
grant select on public.purchase_order_support_documents to authenticated, service_role;
grant all on public.purchase_order_support_documents to service_role;

create policy purchase_order_support_documents_select on public.purchase_order_support_documents
  for select to authenticated
  using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
    )
    or (select public.is_superadmin())
  );

create or replace function public.create_dealer_sale_fee_policy_draft(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_policy_rules jsonb,
  p_proposed_valid_from date,
  p_proposed_valid_until date
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_version integer;
  v_id uuid;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server may create sale fee policy drafts' using errcode = '42501';
  end if;

  if p_dealer_id is null or p_actor_id is null
    or p_policy_rules is null
    or jsonb_typeof(p_policy_rules) is distinct from 'object'
    or p_policy_rules ->> 'schema_version' not in ('1', '2')
    or (
      p_policy_rules ->> 'schema_version' = '2'
      and jsonb_typeof(p_policy_rules -> 'origin_rules') is distinct from 'object'
    )
    or (
      p_proposed_valid_from is not null
      and p_proposed_valid_until is not null
      and p_proposed_valid_until < p_proposed_valid_from
    )
  then
    raise exception 'Invalid sale fee policy draft' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role in ('owner', 'admin')
  ) then
    raise exception 'Only an active dealer owner or admin may create sale fee policy drafts' using errcode = '42501';
  end if;

  perform 1
  from public.dealers d
  where d.id = p_dealer_id
  for update;
  if not found then
    raise exception 'Dealer not found' using errcode = '22023';
  end if;

  select coalesce(max(v.version), 0) + 1
  into v_version
  from public.dealer_sale_fee_policy_versions v
  where v.dealer_id = p_dealer_id;

  insert into public.dealer_sale_fee_policy_versions (
    dealer_id, version, rules, proposed_valid_from, proposed_valid_until, created_by
  ) values (
    p_dealer_id, v_version, p_policy_rules, p_proposed_valid_from, p_proposed_valid_until, p_actor_id
  )
  returning id into v_id;

  return jsonb_build_object('id', v_id, 'version', v_version, 'status', 'draft');
end;
$function$;

revoke all on function public.create_dealer_sale_fee_policy_draft(uuid, uuid, jsonb, date, date)
  from public, anon, authenticated;
grant execute on function public.create_dealer_sale_fee_policy_draft(uuid, uuid, jsonb, date, date)
  to service_role;

create or replace function public.activate_dealer_sale_fee_policy(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_version_id uuid,
  p_approver_name text,
  p_approver_function text,
  p_approval_date date,
  p_evidence_reference text,
  p_evidence_file_path text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rules jsonb;
  v_origin_entry record;
  v_source text;
  v_now timestamptz;
  v_version integer;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server may activate sale fee policies' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_actor_id is null or p_version_id is null then
    raise exception 'Invalid sale fee policy activation details' using errcode = '22023';
  end if;
  if nullif(btrim(p_approver_name), '') is null
    or nullif(btrim(p_approver_function), '') is null
    or p_approval_date is null
    or nullif(btrim(p_evidence_reference), '') is null
    or nullif(btrim(p_evidence_file_path), '') is null
  then
    raise exception 'La activación requiere la declaración profesional y referencia de evidencia completas'
      using errcode = '23514';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_actor_id
      and p.dealer_id = p_dealer_id
      and p.is_active
      and p.role in ('owner', 'admin')
  ) then
    raise exception 'Solo un owner o admin activo del concesionario puede activar la política'
      using errcode = '42501';
  end if;

  perform 1 from public.dealers d where d.id = p_dealer_id for update;
  if not found then
    raise exception 'Dealer not found' using errcode = '22023';
  end if;
  v_now := pg_catalog.clock_timestamp();

  select v.rules, v.version
  into v_rules, v_version
  from public.dealer_sale_fee_policy_versions v
  where v.id = p_version_id
    and v.dealer_id = p_dealer_id
    and v.status = 'draft'
  for update;
  if not found then
    raise exception 'Solo se puede activar un borrador del mismo concesionario'
      using errcode = '23514';
  end if;
  if v_rules ->> 'schema_version' is distinct from '2'
    or jsonb_typeof(v_rules -> 'origin_rules') is distinct from 'object'
    or v_rules -> 'effective' is distinct from 'false'::jsonb
    or v_rules ->> 'concept_origin_mapping' is distinct from 'complete'
    or not coalesce(v_rules -> 'proposal_reference' @> '["F-01","F-02"]'::jsonb, false)
    or v_rules -> 'rules' is distinct from '{
      "imported":{"proposal":"informational"},
      "local":{"proposal":"no_automatic_charge"},
      "dealer_purchase":{"proposal":"included","requirements":["supporting_evidence","agreed_price"]},
      "additional":{"proposal":"additional","requirements":["reason","finance_approval"],"currently_blocked":true}
    }'::jsonb
  then
    raise exception 'La activación requiere reglas v2 completas y cargos adicionales bloqueados'
      using errcode = '23514';
  end if;

  for v_origin_entry in
    select key, value from jsonb_each(v_rules -> 'origin_rules')
  loop
    if nullif(btrim(v_origin_entry.key), '') is null
      or (
        jsonb_typeof(v_origin_entry.value) <> 'null'
        and (
          jsonb_typeof(v_origin_entry.value) <> 'string'
          or v_origin_entry.value #>> '{}' not in ('imported', 'local', 'dealer_purchase', 'excluded')
        )
      )
    then
      raise exception 'La clasificación de orígenes contiene un valor inválido'
        using errcode = '23514';
    end if;
  end loop;

  for v_source in
    select distinct v.source
    from public.vehicles v
    where v.dealer_id = p_dealer_id
      and v.status::text in ('available', 'in_stock', 'reserved')
    order by v.source
  loop
    if not (v_rules -> 'origin_rules' ? v_source)
      or jsonb_typeof(v_rules -> 'origin_rules' -> v_source) is distinct from 'string'
    then
      raise exception 'El origen vendible % no está clasificado', v_source
        using errcode = '23514';
    end if;
  end loop;

  if not exists (
    select 1
    from storage.objects o
    join storage.buckets b on b.id = o.bucket_id
    where o.bucket_id = 'tax-documents'
      and o.name = p_evidence_file_path
      and (storage.foldername(o.name))[1] = p_dealer_id::text
      and lower(o.name) like '%.pdf'
      and coalesce(o.metadata ->> 'mimetype', '') = 'application/pdf'
      and not b.public
  ) then
    raise exception 'El soporte de aprobación debe existir como PDF en el almacenamiento privado del concesionario'
      using errcode = '23514';
  end if;

  update public.dealer_sale_fee_policy_versions v
  set status = 'superseded',
      superseded_at = v_now
  where v.dealer_id = p_dealer_id
    and v.status = 'active';

  update public.dealer_sale_fee_policy_versions v
  set status = 'active',
      activated_at = v_now,
      approver_name = btrim(p_approver_name),
      approver_function = btrim(p_approver_function),
      approval_date = p_approval_date,
      evidence_reference = btrim(p_evidence_reference),
      evidence_file_path = p_evidence_file_path,
      activated_by = p_actor_id
  where v.id = p_version_id
    and v.dealer_id = p_dealer_id
    and v.status = 'draft';

  return jsonb_build_object(
    'id', p_version_id,
    'version', v_version,
    'status', 'active',
    'activated_at', v_now
  );
end;
$function$;

revoke all on function public.activate_dealer_sale_fee_policy(uuid, uuid, uuid, text, text, date, text, text)
  from public, anon, authenticated;
grant execute on function public.activate_dealer_sale_fee_policy(uuid, uuid, uuid, text, text, date, text, text)
  to service_role;

create or replace function public._validate_sale_fee_policy_for_order(
  p_dealer_id uuid,
  p_order jsonb,
  p_fees jsonb,
  p_lead_id uuid,
  p_quote_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_policy public.dealer_sale_fee_policy_versions%rowtype;
  v_vehicle public.vehicles%rowtype;
  v_vehicle_id uuid;
  v_customer_id uuid;
  v_expected_updated_at timestamptz;
  v_origin_value jsonb;
  v_origin text;
  v_fee jsonb;
  v_item_count bigint;
  v_item_amount numeric;
  v_item_itbis numeric;
  v_item_currency text;
  v_purchase_order_currency text;
  v_purchase_order_id uuid;
  v_dealer_invoice_no text;
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server sales flow may validate active sale fee policies'
      using errcode = '42501';
  end if;
  if p_dealer_id is null then
    raise exception 'Invalid sale dealer' using errcode = '22023';
  end if;

  perform 1 from public.dealers d where d.id = p_dealer_id for key share;
  if not found then
    raise exception 'Dealer not found' using errcode = '22023';
  end if;

  select v.* into v_policy
  from public.dealer_sale_fee_policy_versions v
  where v.dealer_id = p_dealer_id
    and v.status = 'active';
  if not found then
    return jsonb_build_object('active', false);
  end if;

  if jsonb_typeof(p_order) is distinct from 'object'
    or nullif(p_order ->> 'fee_policy_id', '')::uuid is distinct from v_policy.id
  then
    raise exception 'La política de cargos cambió; vuelve a calcular la venta'
      using errcode = '40001';
  end if;
  if jsonb_typeof(coalesce(p_fees, '[]'::jsonb)) is distinct from 'array' then
    raise exception 'Las líneas de cargos de venta no son válidas' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) f(value)
    where jsonb_typeof(f.value) is distinct from 'object'
  ) then
    raise exception 'Las líneas de cargos de venta no son válidas' using errcode = '22023';
  end if;

  v_customer_id := nullif(p_order ->> 'customer_id', '')::uuid;
  if v_customer_id is not null then
    perform 1 from public.customers c
    where c.id = v_customer_id and c.dealer_id = p_dealer_id
    for share;
  end if;
  if p_lead_id is not null then
    perform 1 from public.leads l
    where l.id = p_lead_id and l.dealer_id = p_dealer_id
    for share;
  end if;
  if p_quote_id is not null then
    perform 1 from public.lead_vehicle_quotes q
    where q.id = p_quote_id and q.dealer_id = p_dealer_id
    for update;
  end if;

  v_vehicle_id := nullif(p_order ->> 'vehicle_id', '')::uuid;
  select v.* into v_vehicle
  from public.vehicles v
  where v.id = v_vehicle_id and v.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El vehículo no está disponible para venta' using errcode = '23514';
  end if;
  v_expected_updated_at := nullif(p_order ->> 'expected_vehicle_updated_at', '')::timestamptz;
  if v_expected_updated_at is null or v_vehicle.updated_at is distinct from v_expected_updated_at then
    raise exception 'El vehículo cambió; vuelve a calcular la venta'
      using errcode = '40001';
  end if;

  v_origin_value := v_policy.rules -> 'origin_rules' -> v_vehicle.source;
  if v_origin_value is null or jsonb_typeof(v_origin_value) is distinct from 'string' then
    raise exception 'El origen del vehículo no está clasificado en la política activa'
      using errcode = '23514';
  end if;
  v_origin := v_origin_value #>> '{}';
  if v_origin = 'excluded' then
    raise exception 'El origen del vehículo está excluido de la venta bajo la política activa'
      using errcode = '23514';
  end if;
  if v_origin not in ('imported', 'local', 'dealer_purchase') then
    raise exception 'El origen del vehículo no es válido para la política activa'
      using errcode = '23514';
  end if;

  if exists (
    select 1 from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) f(value)
    where f.value ->> 'mode' = 'additional'
  ) then
    raise exception 'Los cargos adicionales siguen bloqueados' using errcode = '23514';
  end if;
  if v_origin = 'local' and jsonb_array_length(coalesce(p_fees, '[]'::jsonb)) <> 0 then
    raise exception 'El origen local no admite cargos automáticos' using errcode = '23514';
  end if;
  if v_origin = 'imported' and exists (
    select 1 from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) f(value)
    where f.value ->> 'mode' is distinct from 'informational'
  ) then
    raise exception 'Los cargos de vehículos importados deben ser informativos' using errcode = '23514';
  end if;
  if v_origin = 'dealer_purchase' and exists (
    select 1 from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) f(value)
    where f.value ->> 'mode' is distinct from 'included'
  ) then
    raise exception 'Los cargos de vehículos comprados a dealer deben estar incluidos' using errcode = '23514';
  end if;

  if v_origin = 'dealer_purchase' then
    if v_vehicle.purchase_price is null or v_vehicle.purchase_price <= 0 then
      raise exception 'La compra a dealer requiere un precio de adquisición pactado'
        using errcode = '23514';
    end if;

    perform 1
    from public.purchase_order_items i
    join public.purchase_orders po
      on po.id = i.purchase_order_id
      and po.dealer_id = i.dealer_id
    where i.dealer_id = p_dealer_id
      and i.vehicle_id = v_vehicle.id
    order by po.id, i.id
    for update of po, i;

    select
      count(*),
      (array_agg(i.amount))[1],
      (array_agg(coalesce(i.itbis, 0)))[1],
      (array_agg(i.currency::text))[1],
      (array_agg(po.currency::text))[1],
      (array_agg(po.id))[1],
      (array_agg(po.dealer_invoice_no))[1]
    into
      v_item_count,
      v_item_amount,
      v_item_itbis,
      v_item_currency,
      v_purchase_order_currency,
      v_purchase_order_id,
      v_dealer_invoice_no
    from public.purchase_order_items i
    join public.purchase_orders po
      on po.id = i.purchase_order_id
      and po.dealer_id = i.dealer_id
    where i.dealer_id = p_dealer_id
      and i.vehicle_id = v_vehicle.id;

    if v_item_count <> 1
      or v_item_currency is distinct from v_vehicle.purchase_currency::text
      or v_purchase_order_currency is distinct from v_vehicle.purchase_currency::text
      or v_item_amount + v_item_itbis is distinct from v_vehicle.purchase_price
    then
      raise exception 'La compra a dealer requiere una única partida con moneda y precio exactos'
        using errcode = '23514';
    end if;

    if v_dealer_invoice_no is not null then
      perform 1
      from public.supplier_tax_documents d
      join storage.objects o
        on o.bucket_id = 'tax-documents'
        and o.name = d.source_file_path
      join storage.buckets b on b.id = o.bucket_id and not b.public
      where d.dealer_id = p_dealer_id
        and d.purchase_order_id = v_purchase_order_id
        and d.record_status = 'active'
        and d.ncf = v_dealer_invoice_no
      order by d.id
      for share of d, o, b;
    end if;

    perform 1
    from public.purchase_order_support_documents d
    join storage.objects o
      on o.bucket_id = 'tax-documents'
      and o.name = d.source_file_path
    join storage.buckets b on b.id = o.bucket_id and not b.public
    where d.dealer_id = p_dealer_id
      and d.purchase_order_id = v_purchase_order_id
      and d.status = 'active'
      and (storage.foldername(o.name))[1] = p_dealer_id::text
    order by d.id
    for share of d, o, b;

    if not (
      (
        v_dealer_invoice_no is not null
        and exists (
          select 1
          from public.supplier_tax_documents d
          join storage.objects o
            on o.bucket_id = 'tax-documents'
            and o.name = d.source_file_path
          join storage.buckets b on b.id = o.bucket_id and not b.public
          where d.dealer_id = p_dealer_id
            and d.purchase_order_id = v_purchase_order_id
            and d.record_status = 'active'
            and d.ncf = v_dealer_invoice_no
        )
      )
      or exists (
        select 1
        from public.purchase_order_support_documents d
        join storage.objects o
          on o.bucket_id = 'tax-documents'
          and o.name = d.source_file_path
        join storage.buckets b on b.id = o.bucket_id and not b.public
        where d.dealer_id = p_dealer_id
          and d.purchase_order_id = v_purchase_order_id
          and d.status = 'active'
          and (storage.foldername(o.name))[1] = p_dealer_id::text
      )
    ) then
      raise exception 'La compra a dealer requiere soporte activo vinculado a la misma orden'
        using errcode = '23514';
    end if;
  end if;

  return jsonb_build_object(
    'active', true,
    'policy_id', v_policy.id,
    'origin', v_origin
  );
end;
$function$;

revoke all on function public._validate_sale_fee_policy_for_order(uuid, jsonb, jsonb, uuid, uuid)
  from public, anon, authenticated, service_role;

create or replace function public.create_sale_order_with_initial_payment_and_fees(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order jsonb,
  p_payment_id uuid,
  p_payment_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid,
  p_fees jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid;
  v_policy jsonb;
  v_policy_active boolean;
  v_fees jsonb := coalesce(p_fees, '[]'::jsonb);
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server sales flow may create sale orders with fees' using errcode = '42501';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) f(value)
    where f.value ->> 'mode' = 'legacy'
  ) then
    raise exception 'Los cargos legacy no se crean desde una venta nueva.' using errcode = '23514';
  end if;

  v_policy := public._validate_sale_fee_policy_for_order(p_dealer_id, p_order, p_fees, null, null);
  v_policy_active := coalesce((v_policy ->> 'active')::boolean, false);
  if v_policy_active then
    select coalesce(
      jsonb_agg(f.value || jsonb_build_object('policy_version', v_policy ->> 'policy_id')),
      '[]'::jsonb
    )
    into v_fees
    from jsonb_array_elements(v_fees) f(value);
  end if;

  v_order_id := public.create_sale_order_with_initial_payment(
    p_dealer_id, p_actor_id, p_order, p_payment_id, p_payment_method, p_cash_box_id, p_bank_account_id
  );

  insert into public.sale_order_fees (
    dealer_id, sale_order_id, concept, amount, currency, mode,
    base_amount, exchange_rate, policy_version, sort_order
  )
  select
    p_dealer_id, v_order_id, f.concept, f.amount,
    coalesce(f.currency, 'DOP')::public.currency, f.mode, f.base_amount,
    f.exchange_rate, coalesce(f.policy_version, 'd1-manual-v1'), coalesce(f.sort_order, 0)
  from jsonb_to_recordset(v_fees) as f(
    concept text, amount numeric, currency text, mode text,
    base_amount numeric, exchange_rate numeric, policy_version text, sort_order smallint
  );

  if v_policy_active or jsonb_array_length(v_fees) > 0 then
    update public.sale_orders o
    set
      placa_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'placa' and f.mode = 'additional'), 0),
      marbete_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'marbete' and f.mode = 'additional'), 0),
      co2_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'co2' and f.mode = 'additional'), 0)
    where o.id = v_order_id and o.dealer_id = p_dealer_id;
  end if;

  return v_order_id;
end;
$function$;

create or replace function public.create_sale_order_with_initial_payment_from_lead_with_quote_and_fees(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_order jsonb,
  p_payment_id uuid,
  p_payment_method text,
  p_cash_box_id uuid,
  p_bank_account_id uuid,
  p_lead_id uuid,
  p_quote_id uuid,
  p_fees jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order_id uuid;
  v_policy jsonb;
  v_policy_active boolean;
  v_fees jsonb := coalesce(p_fees, '[]'::jsonb);
begin
  if auth.role() is distinct from 'service_role' then
    raise exception 'Only the server sales flow may create sale orders with fees' using errcode = '42501';
  end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) f(value)
    where f.value ->> 'mode' = 'legacy'
  ) then
    raise exception 'Los cargos legacy no se crean desde una venta nueva.' using errcode = '23514';
  end if;

  v_policy := public._validate_sale_fee_policy_for_order(p_dealer_id, p_order, p_fees, p_lead_id, p_quote_id);
  v_policy_active := coalesce((v_policy ->> 'active')::boolean, false);
  if v_policy_active then
    select coalesce(
      jsonb_agg(f.value || jsonb_build_object('policy_version', v_policy ->> 'policy_id')),
      '[]'::jsonb
    )
    into v_fees
    from jsonb_array_elements(v_fees) f(value);
  end if;

  v_order_id := public.create_sale_order_with_initial_payment_from_lead_with_quote(
    p_dealer_id, p_actor_id, p_order, p_payment_id, p_payment_method, p_cash_box_id, p_bank_account_id, p_lead_id, p_quote_id
  );

  insert into public.sale_order_fees (
    dealer_id, sale_order_id, concept, amount, currency, mode,
    base_amount, exchange_rate, policy_version, sort_order
  )
  select
    p_dealer_id, v_order_id, f.concept, f.amount,
    coalesce(f.currency, 'DOP')::public.currency, f.mode, f.base_amount,
    f.exchange_rate, coalesce(f.policy_version, 'd1-manual-v1'), coalesce(f.sort_order, 0)
  from jsonb_to_recordset(v_fees) as f(
    concept text, amount numeric, currency text, mode text,
    base_amount numeric, exchange_rate numeric, policy_version text, sort_order smallint
  );

  if v_policy_active or jsonb_array_length(v_fees) > 0 then
    update public.sale_orders o
    set
      placa_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'placa' and f.mode = 'additional'), 0),
      marbete_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'marbete' and f.mode = 'additional'), 0),
      co2_amount = coalesce((select f.amount from public.sale_order_fees f where f.sale_order_id = v_order_id and f.dealer_id = p_dealer_id and f.concept = 'co2' and f.mode = 'additional'), 0)
    where o.id = v_order_id and o.dealer_id = p_dealer_id;
  end if;

  return v_order_id;
end;
$function$;

revoke all on function public.create_sale_order_with_initial_payment_and_fees(uuid, uuid, jsonb, uuid, text, uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke all on function public.create_sale_order_with_initial_payment_from_lead_with_quote_and_fees(uuid, uuid, jsonb, uuid, text, uuid, uuid, uuid, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.create_sale_order_with_initial_payment_and_fees(uuid, uuid, jsonb, uuid, text, uuid, uuid, jsonb)
  to service_role;
grant execute on function public.create_sale_order_with_initial_payment_from_lead_with_quote_and_fees(uuid, uuid, jsonb, uuid, text, uuid, uuid, uuid, uuid, jsonb)
  to service_role;
