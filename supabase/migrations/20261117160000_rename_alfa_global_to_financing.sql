-- -----------------------------------------------------------------------------
-- Reemplazar la modalidad específica 'alfa_global' por 'financing' y eliminar
-- referencias a Alfa Global en códigos de documentos y detección de modalidad.
-- Cada dealer configura sus propias financieras en dealer_financial_entities.
-- -----------------------------------------------------------------------------

alter table public.sale_document_policies
  disable trigger user;

alter table public.sale_document_policies
  drop constraint if exists sale_document_policies_modality_check;

update public.sale_document_policies p
set modality = 'financing'
where p.modality = 'alfa_global'
  and not exists (
    select 1
    from public.sale_document_policies existing
    where existing.dealer_id = p.dealer_id
      and existing.modality = 'financing'
      and existing.version = p.version
  );

delete from public.sale_document_policies
where modality = 'alfa_global';

alter table public.sale_document_policies
  add constraint sale_document_policies_modality_check
  check (modality in ('financing', 'bank', 'bank_cash', 'bank_additional'));

alter table public.sale_document_policies
  enable trigger user;

comment on column public.sale_document_policies.modality is
  'Modalidades documentales: financing (financiamiento propio/financiera), bank, bank_cash y overlay bank_additional.';

-- Migrar códigos y modalidades en catálogo de plantillas y requisitos existentes
alter table public.document_template_versions
  disable trigger user;

update public.document_template_versions
set modality = 'financing'
where modality = 'alfa_global';

alter table public.document_template_versions
  enable trigger user;

update public.document_templates t
set
  code = case t.code
    when 'solicitud_credito_alfa' then 'solicitud_credito'
    when 'carta_aprobacion_prestamo_alfa' then 'carta_aprobacion_prestamo'
    when 'carta_autorizacion_deposito_alfa' then 'carta_autorizacion_deposito'
  end,
  name = case t.code
    when 'solicitud_credito_alfa' then 'Formulario solicitud de crédito'
    when 'carta_aprobacion_prestamo_alfa' then 'Carta de aprobación de préstamo'
    when 'carta_autorizacion_deposito_alfa' then 'Carta de instrucciones y autorización de depósito'
  end
where t.code in ('solicitud_credito_alfa', 'carta_aprobacion_prestamo_alfa', 'carta_autorizacion_deposito_alfa')
  and not exists (
    select 1
    from public.document_templates existing
    where existing.scope = t.scope
      and coalesce(existing.dealer_id, '00000000-0000-0000-0000-000000000000'::uuid)
        = coalesce(t.dealer_id, '00000000-0000-0000-0000-000000000000'::uuid)
      and existing.code = case t.code
        when 'solicitud_credito_alfa' then 'solicitud_credito'
        when 'carta_aprobacion_prestamo_alfa' then 'carta_aprobacion_prestamo'
        when 'carta_autorizacion_deposito_alfa' then 'carta_autorizacion_deposito'
      end
  );

alter table public.sale_document_policy_requirements
  disable trigger user;

update public.sale_document_policy_requirements r
set document_code = case r.document_code
  when 'solicitud_credito_alfa' then 'solicitud_credito'
  when 'carta_aprobacion_prestamo_alfa' then 'carta_aprobacion_prestamo'
  when 'carta_autorizacion_deposito_alfa' then 'carta_autorizacion_deposito'
end
where r.document_code in ('solicitud_credito_alfa', 'carta_aprobacion_prestamo_alfa', 'carta_autorizacion_deposito_alfa')
  and not exists (
    select 1
    from public.sale_document_policy_requirements existing
    where existing.dealer_id = r.dealer_id
      and existing.policy_id = r.policy_id
      and existing.stage = r.stage
      and existing.document_code = case r.document_code
        when 'solicitud_credito_alfa' then 'solicitud_credito'
        when 'carta_aprobacion_prestamo_alfa' then 'carta_aprobacion_prestamo'
        when 'carta_autorizacion_deposito_alfa' then 'carta_autorizacion_deposito'
      end
  );

delete from public.sale_document_policy_requirements
where document_code in ('solicitud_credito_alfa', 'carta_aprobacion_prestamo_alfa', 'carta_autorizacion_deposito_alfa');

alter table public.sale_document_policy_requirements
  enable trigger user;

update public.documents
set sale_document_code = case sale_document_code
  when 'solicitud_credito_alfa' then 'solicitud_credito'
  when 'carta_aprobacion_prestamo_alfa' then 'carta_aprobacion_prestamo'
  when 'carta_autorizacion_deposito_alfa' then 'carta_autorizacion_deposito'
end
where sale_document_code in ('solicitud_credito_alfa', 'carta_aprobacion_prestamo_alfa', 'carta_autorizacion_deposito_alfa');

update public.sale_document_artifacts
set document_code = case document_code
  when 'solicitud_credito_alfa' then 'solicitud_credito'
  when 'carta_aprobacion_prestamo_alfa' then 'carta_aprobacion_prestamo'
  when 'carta_autorizacion_deposito_alfa' then 'carta_autorizacion_deposito'
end
where document_code in ('solicitud_credito_alfa', 'carta_aprobacion_prestamo_alfa', 'carta_autorizacion_deposito_alfa');

create or replace function public.validate_sale_order_documents(
  p_order_id uuid,
  p_dealer_id uuid,
  p_stage text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_base_modality text;
  v_has_dealer_additional boolean;
  v_modalities text[];
  v_modality text;
  v_policy_id uuid;
  v_missing_codes text[] := array[]::text[];
  v_policy_missing_codes text[];
  v_missing_modalities text[] := array[]::text[];
begin
  if p_stage is null or p_stage not in ('before_confirm', 'before_invoice', 'before_delivery') then
    return jsonb_build_object('allowed', false, 'message', 'Etapa documental inválida.', 'missing_codes', array[]::text[]);
  end if;

  select
    case
      when o.sale_type::text = 'cash' then 'bank_cash'
      when (
        coalesce(o.dealer_financed_amount, 0) > 0
        and coalesce(o.financed_amount, 0) <= coalesce(o.dealer_financed_amount, 0)
      ) or lower(btrim(coalesce(o.financing_institution, ''))) like '%financiamiento propio%'
        then 'financing'
      else 'bank'
    end,
    coalesce(o.dealer_financed_amount, 0) > 0
      and coalesce(o.financed_amount, 0) > coalesce(o.dealer_financed_amount, 0)
  into v_base_modality, v_has_dealer_additional
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id;

  if not found then
    return jsonb_build_object('allowed', false, 'message', 'La orden no existe para este dealer.', 'missing_codes', array[]::text[]);
  end if;

  v_modalities := array[v_base_modality];
  if v_has_dealer_additional then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;

  foreach v_modality in array v_modalities loop
    select p.id into v_policy_id
    from public.sale_document_policies p
    where p.dealer_id = p_dealer_id and p.modality = v_modality and p.status = 'active';

    if not found then
      v_missing_modalities := array_append(v_missing_modalities, v_modality);
      continue;
    end if;

    select coalesce(array_agg(r.document_code order by r.document_code), array[]::text[])
      into v_policy_missing_codes
    from public.sale_document_policy_requirements r
    where r.dealer_id = p_dealer_id
      and r.policy_id = v_policy_id
      and r.stage = p_stage
      and r.document_code not in (
        'autorizacion_incautar_vehiculo',
        'autorizacion_venta_entrega_voluntaria',
        'contrato_venta_blanco'
      )
      and not exists (
        select 1
        from public.documents d
        where d.dealer_id = p_dealer_id
          and d.sale_order_id = p_order_id
          and d.sale_document_code = r.document_code
      );

    v_missing_codes := v_missing_codes || v_policy_missing_codes;
  end loop;

  select coalesce(array_agg(distinct code order by code), array[]::text[])
    into v_missing_codes
  from unnest(v_missing_codes) as missing(code);

  if cardinality(v_missing_modalities) > 0 then
    return jsonb_build_object(
      'allowed', false,
      'message', format(
        'No existe una política documental activa para modalidad %s en etapa %s; crea y aprueba la configuración antes de continuar.',
        array_to_string(v_missing_modalities, ', '), p_stage
      ),
      'missing_codes', v_missing_codes
    );
  end if;

  if cardinality(v_missing_codes) > 0 then
    return jsonb_build_object(
      'allowed', false,
      'message', format(
        'Faltan documentos obligatorios para avanzar la etapa (%s): %s.',
        p_stage, array_to_string(v_missing_codes, ', ')
      ),
      'missing_codes', v_missing_codes
    );
  end if;

  return jsonb_build_object('allowed', true, 'message', null, 'missing_codes', array[]::text[]);
end;
$function$;
