-- Las tasas DGII de vehículos importados se cobran como líneas exentas (modo additional):
-- el vehículo se valoriza como precio de lista menos tasas y el total de la orden es el precio de lista.
-- Se actualiza la validación de la política activa y la activación de borradores para el nuevo modo.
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
      "imported":{"proposal":"additional"},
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


  if v_origin = 'local' and jsonb_array_length(coalesce(p_fees, '[]'::jsonb)) <> 0 then
    raise exception 'El origen local no admite cargos automáticos' using errcode = '23514';
  end if;
  if v_origin = 'imported' and exists (
    select 1 from jsonb_array_elements(coalesce(p_fees, '[]'::jsonb)) f(value)
    where f.value ->> 'mode' is distinct from 'additional'
  ) then
    raise exception 'Los cargos de vehículos importados deben ser cobrables' using errcode = '23514';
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
revoke all on function public.activate_dealer_sale_fee_policy(uuid, uuid, uuid, text, text, date, text, text)
  from public, anon, authenticated;
grant execute on function public.activate_dealer_sale_fee_policy(uuid, uuid, uuid, text, text, date, text, text)
  to service_role;
