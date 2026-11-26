-- Modalidad documental compartida: no cambia el payment_mode operativo.
create or replace function public.resolve_sale_document_modalities(
  p_order_id uuid,
  p_dealer_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_sale_type text;
  v_institution_name text;
  v_dealer_financed numeric;
  v_financed numeric;
  v_external_count integer;
  v_single_external_name text;
  v_bank_portion numeric;
  v_base text;
  v_additional boolean;
  v_modalities text[];
begin
  select o.sale_type::text,
         coalesce(nullif(btrim(o.financing_institution), ''), nullif(btrim(fe.name), '')),
         coalesce(o.dealer_financed_amount, 0),
         coalesce(o.financed_amount, 0)
  into v_sale_type, v_institution_name, v_dealer_financed, v_financed
  from public.sale_orders o
  left join public.dealer_financial_entities fe
    on fe.id = o.financing_institution_id and fe.dealer_id = o.dealer_id
  where o.id = p_order_id and o.dealer_id = p_dealer_id;

  if not found then
    return jsonb_build_object('base', null, 'additional', false, 'modalities', array[]::text[]);
  end if;

  select count(*)::integer, max(l.entity_name)
    into v_external_count, v_single_external_name
  from public.sale_order_financing_legs l
  where l.dealer_id = p_dealer_id
    and l.sale_order_id = p_order_id
    and l.creditor_kind = 'external';

  if v_institution_name is null and v_external_count = 1 then
    v_institution_name := v_single_external_name;
  end if;
  v_bank_portion := greatest(0, v_financed - v_dealer_financed);
  v_base := case
    when v_sale_type = 'cash' then 'bank_cash'
    when lower(btrim(coalesce(v_institution_name, ''))) like '%financiamiento propio%'
      or (v_external_count <= 1 and lower(btrim(coalesce(v_institution_name, ''))) = 'alfa global')
      or (v_dealer_financed > 0 and v_bank_portion <= 0 and v_external_count = 0)
      then 'financing'
    else 'bank'
  end;
  v_additional := (v_dealer_financed > 0 and v_bank_portion > 0) or v_external_count > 1;
  v_modalities := array[v_base];
  if v_additional then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;
  return jsonb_build_object('base', v_base, 'additional', v_additional, 'modalities', v_modalities);
end;
$function$;

revoke all on function public.resolve_sale_document_modalities(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.resolve_sale_document_modalities(uuid, uuid) to service_role;

-- Patch only the modality selection in the established validator, preserving
-- its catalog, evidence, payment-context and transition gates.
do $migration$
declare
  v_definition text := pg_get_functiondef(
    'public.validate_sale_order_documents_without_exceptions(uuid, uuid, text)'::regprocedure
  );
  v_old_base text := $old$
  v_base_modality := case
    when v_payment_mode = 'cash' then 'bank_cash'
    when v_payment_mode = 'internal_financing' then 'financing'
    else 'bank'
  end;
$old$;
  v_old_modes text := $old$
  v_modalities := array[v_base_modality];
  if v_has_internal_add then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;
$old$;
  v_new_modes text := $new$
  select array_agg(mode.value order by mode.ordinality)
    into v_modalities
  from jsonb_array_elements_text(
    public.resolve_sale_document_modalities(p_order_id, p_dealer_id)->'modalities'
  ) with ordinality as mode(value, ordinality);
$new$;
begin
  -- pg_get_functiondef preserves CRLF from historical migration source files.
  v_definition := replace(v_definition, E'\r\n', E'\n');
  if position(v_old_base in v_definition) = 0 or position(v_old_modes in v_definition) = 0 then
    raise exception 'La definición vigente del gate documental cambió; resolver la modalidad manualmente antes de migrar.';
  end if;
  v_definition := replace(v_definition, v_old_base, '');
  v_definition := replace(v_definition, v_old_modes, v_new_modes);
  execute v_definition;
end;
$migration$;

-- El wrapper de excepciones y la RPC de concesión deben usar el mismo resolver.
do $migration$
declare
  v_definition text;
  v_old_wrapper text := $old$
  v_payment_mode := coalesce(v_ctx->>'payment_mode', 'bank');
  v_modalities := array[case
    when v_payment_mode = 'cash' then 'bank_cash'
    when v_payment_mode = 'internal_financing' then 'financing'
    else 'bank'
  end];
  if coalesce((v_ctx->>'has_internal_additional')::boolean, false) then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;
$old$;
  v_new_wrapper text := $new$
  select array_agg(mode.value order by mode.ordinality)
    into v_modalities
  from jsonb_array_elements_text(
    public.resolve_sale_document_modalities(p_order_id, p_dealer_id)->'modalities'
  ) with ordinality as mode(value, ordinality);
$new$;
  v_old_rpc text := $old$
  v_modality := case coalesce(v_ctx->>'payment_mode', 'bank')
    when 'cash' then 'bank_cash'
    when 'internal_financing' then 'financing'
    else 'bank'
  end;
  v_modalities := array[v_modality];
  if coalesce((v_ctx->>'has_internal_additional')::boolean, false) then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;
$old$;
  v_new_rpc text := $new$
  select array_agg(mode.value order by mode.ordinality)
    into v_modalities
  from jsonb_array_elements_text(
    public.resolve_sale_document_modalities(p_sale_order_id, p_dealer_id)->'modalities'
  ) with ordinality as mode(value, ordinality);
  if cardinality(v_modalities) = 0 then
    raise exception 'La orden no existe para este dealer.' using errcode = '42501';
  end if;
$new$;
begin
  v_definition := pg_get_functiondef(
    'public.validate_sale_order_documents(uuid, uuid, text)'::regprocedure
  );
  v_definition := replace(v_definition, E'\r\n', E'\n');
  if position(v_old_wrapper in v_definition) = 0 then
    raise exception 'El wrapper vigente del gate documental cambió; resolver la modalidad manualmente antes de migrar.';
  end if;
  execute replace(v_definition, v_old_wrapper, v_new_wrapper);

  v_definition := pg_get_functiondef(
    'public.grant_sale_document_exception(uuid, uuid, uuid, text, text, text)'::regprocedure
  );
  v_definition := replace(v_definition, E'\r\n', E'\n');
  if position(v_old_rpc in v_definition) = 0 then
    raise exception 'La RPC vigente de excepciones cambió; resolver la modalidad manualmente antes de migrar.';
  end if;
  execute replace(v_definition, v_old_rpc, v_new_rpc);
end;
$migration$;
