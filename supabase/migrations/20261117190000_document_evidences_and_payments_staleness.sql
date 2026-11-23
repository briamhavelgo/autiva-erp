-- -----------------------------------------------------------------------------
-- Remediación de 3 hallazgos pendientes:
-- 1. Integración de evidencias externas y trámites post_delivery en validate_sale_order_documents.
-- 2. Alcance 'payments' en document_code_matches_scopes y trigger selectivo en public.payments.
-- 3. Soporte de pagos vinculados por sale_order_id o receivables.sale_order_id en contexto operativo.
-- -----------------------------------------------------------------------------

create or replace function public.resolve_sale_operation_context(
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
  v_order public.sale_orders%rowtype;
  v_vehicle_source text := 'purchase';
  v_trade_in record;
  v_has_trade_in boolean := false;
  v_trade_in_mode text := 'none';
  v_trade_in_loan boolean := false;
  v_has_active_payments boolean := false;
  v_has_deposits boolean := false;
  v_bank_portion numeric := 0;
  v_dealer_financed numeric := 0;
  v_financed numeric := 0;
  v_payment_mode text := 'bank';
  v_has_internal_additional boolean := false;
  v_ctx jsonb;
  v_process text := 'sale';
  v_has_discount boolean := false;
  v_has_bank_check boolean := false;
  v_has_pending_reg boolean := false;
  v_credit_approved boolean := false;
begin
  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id;

  if not found then
    return '{}'::jsonb;
  end if;

  if v_order.vehicle_id is not null then
    select coalesce(v.source::text, 'purchase') into v_vehicle_source
    from public.vehicles v
    where v.id = v_order.vehicle_id and v.dealer_id = p_dealer_id;
    if not found then
      v_vehicle_source := 'purchase';
    end if;
  end if;

  select t.settlement_mode, t.has_pending_loan
    into v_trade_in
  from public.sale_trade_ins t
  where t.dealer_id = p_dealer_id and t.sale_order_id = p_order_id
  limit 1;

  if found then
    v_has_trade_in := true;
    v_trade_in_mode := case
      when v_trade_in.settlement_mode = 'consignment_for_initial' then 'consignment_for_initial'
      else 'agreed_value'
    end;
    v_trade_in_loan := coalesce(v_trade_in.has_pending_loan, false);
  end if;

  select exists (
    select 1
    from public.payments p
    left join public.receivables r
      on r.id = p.receivable_id and r.dealer_id = p.dealer_id
    where p.dealer_id = p_dealer_id
      and p.record_status = 'active'
      and (p.sale_order_id = p_order_id or r.sale_order_id = p_order_id)
  ) into v_has_active_payments;

  v_has_deposits := coalesce(v_order.down_payment, 0) > 0 or v_has_active_payments;

  v_financed := coalesce(v_order.financed_amount, 0);
  v_dealer_financed := coalesce(v_order.dealer_financed_amount, 0);
  v_bank_portion := greatest(0, v_financed - v_dealer_financed);

  v_payment_mode := case
    when v_order.sale_type::text = 'cash' then 'cash'
    when lower(btrim(coalesce(v_order.financing_institution, ''))) like '%financiamiento propio%'
      or (v_dealer_financed > 0 and v_bank_portion <= 0)
      then 'internal_financing'
    else 'bank'
  end;

  v_has_internal_additional := v_dealer_financed > 0 and v_bank_portion > 0;

  v_ctx := coalesce(v_order.operation_context, '{}'::jsonb);
  v_process := case when v_ctx->>'process' = 'recovery' then 'recovery' else 'sale' end;
  v_has_discount := coalesce((v_ctx->>'has_discount')::boolean, false);
  v_has_bank_check := case
    when jsonb_typeof(v_ctx->'has_bank_check_or_commission') = 'boolean'
      then (v_ctx->>'has_bank_check_or_commission')::boolean
    else (v_payment_mode = 'bank')
  end;
  v_has_pending_reg := case
    when jsonb_typeof(v_ctx->'has_pending_registration') = 'boolean'
      then (v_ctx->>'has_pending_registration')::boolean
    else (v_vehicle_source = 'import')
  end;
  v_credit_approved := coalesce((v_ctx->>'credit_approved')::boolean, false);

  return jsonb_build_object(
    'process', v_process,
    'vehicle_source', v_vehicle_source,
    'payment_mode', v_payment_mode,
    'has_internal_additional', v_has_internal_additional,
    'trade_in_mode', v_trade_in_mode,
    'has_trade_in', v_has_trade_in,
    'has_trade_in_loan_payoff', v_trade_in_loan,
    'has_discount', v_has_discount,
    'has_deposits', v_has_deposits,
    'has_bank_check_or_commission', v_has_bank_check,
    'has_pending_registration', v_has_pending_reg,
    'credit_approved', v_credit_approved
  );
end;
$function$;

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
  v_order public.sale_orders%rowtype;
  v_ctx jsonb;
  v_payment_mode text;
  v_has_internal_add boolean;
  v_base_modality text;
  v_modalities text[];
  v_modality text;
  v_policy_id uuid;
  v_missing_codes text[] := array[]::text[];
  v_policy_missing_codes text[];
  v_missing_modalities text[] := array[]::text[];
  v_catalog_missing_codes text[];
  v_evidence_missing_codes text[];
  v_has_active_catalog boolean := false;
begin
  if p_stage is null or p_stage not in ('before_confirm', 'before_invoice', 'before_delivery', 'post_delivery') then
    return jsonb_build_object('allowed', false, 'message', 'Etapa documental inválida.', 'missing_codes', array[]::text[]);
  end if;

  select * into v_order
  from public.sale_orders o
  where o.id = p_order_id and o.dealer_id = p_dealer_id;

  if not found then
    return jsonb_build_object('allowed', false, 'message', 'La orden no existe para este dealer.', 'missing_codes', array[]::text[]);
  end if;

  v_ctx := public.resolve_sale_operation_context(p_order_id, p_dealer_id);
  v_payment_mode := coalesce(v_ctx->>'payment_mode', 'bank');
  v_has_internal_add := coalesce((v_ctx->>'has_internal_additional')::boolean, false);

  v_base_modality := case
    when v_payment_mode = 'cash' then 'bank_cash'
    when v_payment_mode = 'internal_financing' then 'financing'
    else 'bank'
  end;

  select exists (
    select 1
    from public.document_templates dt
    where dt.status = 'active'
      and ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
      and coalesce(dt.rules->>'stage', '') = p_stage
      and coalesce((dt.rules->>'disabled')::boolean, false) = false
  ) into v_has_active_catalog;

  v_modalities := array[v_base_modality];
  if v_has_internal_add then
    v_modalities := array_append(v_modalities, 'bank_additional');
  end if;

  -- A) Evaluación de políticas explícitas del dealer (no aplican a post_delivery salvo que existan)
  if p_stage <> 'post_delivery' then
    foreach v_modality in array v_modalities loop
      select p.id into v_policy_id
      from public.sale_document_policies p
      where p.dealer_id = p_dealer_id and p.modality = v_modality and p.status = 'active';

      if not found then
        if not v_has_active_catalog then
          v_missing_modalities := array_append(v_missing_modalities, v_modality);
        end if;
        continue;
      end if;

      with effective_templates as (
        select distinct on (dt.code)
          dt.code,
          dt.status,
          dt.fulfillment_mode,
          dt.rules
        from public.document_templates dt
        where ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
        order by
          dt.code,
          case
            when dt.scope = 'dealer' and (dt.status = 'active' or coalesce((dt.rules->>'disabled')::boolean, false)) then 0
            when dt.scope = 'global' and dt.status = 'active' then 1
            when dt.scope = 'dealer' then 2
            else 3
          end
      )
      select coalesce(array_agg(r.document_code order by r.document_code), array[]::text[])
        into v_policy_missing_codes
      from public.sale_document_policy_requirements r
      left join effective_templates et on et.code = r.document_code
      left join public.sale_document_compliance c
        on c.dealer_id = p_dealer_id
       and c.sale_order_id = p_order_id
       and c.document_code = r.document_code
      where r.dealer_id = p_dealer_id
        and r.policy_id = v_policy_id
        and r.stage = p_stage
        and r.document_code not in (
          'autorizacion_incautar_vehiculo',
          'autorizacion_venta_entrega_voluntaria',
          'contrato_venta_blanco'
        )
        and coalesce((et.rules->>'disabled')::boolean, false) = false
        and (
          c.id is null
          or c.is_stale = true
          or (
            et.fulfillment_mode = 'generable'
            and coalesce((et.rules->>'requires_signature')::boolean, true) = false
            and (
              c.status not in ('generated', 'accepted')
              or c.latest_artifact_id is null
              or not exists (
                select 1 from public.sale_document_artifacts a
                where a.id = c.latest_artifact_id
                  and a.dealer_id = p_dealer_id
                  and a.sale_order_id = p_order_id
                  and a.document_code = r.document_code
              )
            )
          )
          or (
            et.fulfillment_mode = 'generable'
            and coalesce((et.rules->>'requires_signature')::boolean, true) = true
            and (
              c.status <> 'accepted'
              or c.review_status <> 'accepted'
              or c.signed_document_id is null
              or not exists (
                select 1
                from public.documents d
                join public.sale_document_artifacts a
                  on a.id = d.artifact_id
                 and a.dealer_id = p_dealer_id
                 and a.sale_order_id = p_order_id
                 and a.document_code = r.document_code
                where d.id = c.signed_document_id
                  and d.dealer_id = p_dealer_id
                  and d.sale_order_id = p_order_id
                  and d.sale_document_code = r.document_code
                  and d.review_status = 'accepted'
                  and d.is_signed_copy = true
                  and (c.latest_artifact_id is null or d.artifact_id = c.latest_artifact_id)
              )
            )
          )
          or (
            coalesce(et.fulfillment_mode, 'pending_content') <> 'generable'
            and (
              c.status <> 'accepted'
              or c.review_status <> 'accepted'
              or c.signed_document_id is null
              or not exists (
                select 1
                from public.documents d
                where d.id = c.signed_document_id
                  and d.dealer_id = p_dealer_id
                  and d.sale_order_id = p_order_id
                  and d.sale_document_code = r.document_code
                  and d.review_status = 'accepted'
              )
            )
          )
        );

      v_missing_codes := v_missing_codes || v_policy_missing_codes;
    end loop;
  end if;

  -- B) Evaluación del catálogo efectivo global/dealer en BD
  with effective_templates as (
    select distinct on (dt.code)
      dt.code,
      dt.status,
      dt.process_code,
      dt.fulfillment_mode,
      dt.rules
    from public.document_templates dt
    where ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
    order by
      dt.code,
      case
        when dt.scope = 'dealer' and (dt.status = 'active' or coalesce((dt.rules->>'disabled')::boolean, false)) then 0
        when dt.scope = 'global' and dt.status = 'active' then 1
        when dt.scope = 'dealer' then 2
        else 3
      end
  )
  select coalesce(array_agg(et.code order by et.code), array[]::text[])
    into v_catalog_missing_codes
  from effective_templates et
  left join public.sale_document_compliance c
    on c.dealer_id = p_dealer_id
   and c.sale_order_id = p_order_id
   and c.document_code = et.code
  where et.status = 'active'
    and coalesce(et.rules->>'stage', '') = p_stage
    and et.code <> 'contrato_venta_blanco'
    and public.document_rule_applies(et.process_code, et.rules, v_ctx)
    and (
      c.id is null
      or c.is_stale = true
      or (
        et.fulfillment_mode = 'generable'
        and coalesce((et.rules->>'requires_signature')::boolean, true) = false
        and (
          c.status not in ('generated', 'accepted')
          or c.latest_artifact_id is null
          or not exists (
            select 1 from public.sale_document_artifacts a
            where a.id = c.latest_artifact_id
              and a.dealer_id = p_dealer_id
              and a.sale_order_id = p_order_id
              and a.document_code = et.code
          )
        )
      )
      or (
        et.fulfillment_mode = 'generable'
        and coalesce((et.rules->>'requires_signature')::boolean, true) = true
        and (
          c.status <> 'accepted'
          or c.review_status <> 'accepted'
          or c.signed_document_id is null
          or not exists (
            select 1
            from public.documents d
            join public.sale_document_artifacts a
              on a.id = d.artifact_id
             and a.dealer_id = p_dealer_id
             and a.sale_order_id = p_order_id
             and a.document_code = et.code
            where d.id = c.signed_document_id
              and d.dealer_id = p_dealer_id
              and d.sale_order_id = p_order_id
              and d.sale_document_code = et.code
              and d.review_status = 'accepted'
              and d.is_signed_copy = true
              and (c.latest_artifact_id is null or d.artifact_id = c.latest_artifact_id)
          )
        )
      )
      or (
        et.fulfillment_mode <> 'generable'
        and (
          c.status <> 'accepted'
          or c.review_status <> 'accepted'
          or c.signed_document_id is null
          or not exists (
            select 1
            from public.documents d
            where d.id = c.signed_document_id
              and d.dealer_id = p_dealer_id
              and d.sale_order_id = p_order_id
              and d.sale_document_code = et.code
              and d.review_status = 'accepted'
          )
        )
      )
    );

  v_missing_codes := v_missing_codes || coalesce(v_catalog_missing_codes, array[]::text[]);

  -- C) Evidencias externas estándar integradas con el bloqueo de etapa
  with builtin_evidences(code, process_code, rules) as (
    values
      (
        'evidencia_aprobacion_bancaria',
        'financiamiento_bancario',
        '{"stage":"before_invoice","payment_modes":["bank"],"requires_external_evidence":true,"requires_generation":false,"requires_signature":false}'::jsonb
      ),
      (
        'evidencia_comprobante_deposito',
        'registro_depositos',
        '{"stage":"before_invoice","requires_deposits":true,"requires_external_evidence":true,"requires_generation":false,"requires_signature":false}'::jsonb
      ),
      (
        'evidencia_placa_provisional',
        'matricula_traspaso',
        '{"stage":"before_delivery","import_or_pending_registration":true,"requires_external_evidence":true,"requires_generation":false,"requires_signature":false}'::jsonb
      ),
      (
        'evidencia_autorizacion_pago_dgii',
        'matricula_traspaso',
        '{"stage":"post_delivery","requires_pending_registration":true,"requires_external_evidence":true,"requires_generation":false,"requires_signature":false}'::jsonb
      )
  ),
  effective_templates as (
    select distinct on (dt.code)
      dt.code,
      dt.status,
      dt.process_code,
      dt.rules
    from public.document_templates dt
    where ((dt.scope = 'dealer' and dt.dealer_id = p_dealer_id) or (dt.scope = 'global' and dt.dealer_id is null))
    order by
      dt.code,
      case
        when dt.scope = 'dealer' and (dt.status = 'active' or coalesce((dt.rules->>'disabled')::boolean, false)) then 0
        when dt.scope = 'global' and dt.status = 'active' then 1
        when dt.scope = 'dealer' then 2
        else 3
      end
  ),
  resolved_evidences as (
    select
      be.code,
      coalesce(et.process_code, be.process_code) as process_code,
      case
        when et.code is not null then be.rules || et.rules
        else be.rules
      end as rules,
      coalesce(et.status, 'active') as status
    from builtin_evidences be
    left join effective_templates et on et.code = be.code
  )
  select coalesce(array_agg(re.code order by re.code), array[]::text[])
    into v_evidence_missing_codes
  from resolved_evidences re
  left join public.sale_document_compliance c
    on c.dealer_id = p_dealer_id
   and c.sale_order_id = p_order_id
   and c.document_code = re.code
  where re.status = 'active'
    and coalesce(re.rules->>'stage', '') = p_stage
    and public.document_rule_applies(re.process_code, re.rules, v_ctx)
    and (
      c.id is null
      or c.is_stale = true
      or c.status <> 'accepted'
      or c.review_status <> 'accepted'
      or c.signed_document_id is null
      or not exists (
        select 1
        from public.documents d
        where d.id = c.signed_document_id
          and d.dealer_id = p_dealer_id
          and d.sale_order_id = p_order_id
          and d.sale_document_code = re.code
          and d.review_status = 'accepted'
      )
    );

  v_missing_codes := v_missing_codes || coalesce(v_evidence_missing_codes, array[]::text[]);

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

-- Alcance 'payments' para invalidación selectiva por movimientos de pago
create or replace function public.document_code_matches_scopes(
  p_code text,
  p_scopes text[]
)
returns boolean
language sql
immutable
set search_path = ''
as $sql$
  select case p_code
    when 'conduce_vehiculo' then p_scopes && array['parties', 'vehicle', 'dates']
    when 'conduce_vehiculo_en_proceso_venta' then p_scopes && array['parties', 'vehicle', 'dates']
    when 'declaracion_responsabilidad_recepcion' then p_scopes && array['parties', 'vehicle', 'dates']
    when 'declaracion_garantia_vehiculo' then p_scopes && array['parties', 'vehicle', 'warranty', 'dates']
    when 'reconocimiento_garantia_vehiculo' then p_scopes && array['parties', 'vehicle', 'warranty', 'dates']
    when 'cuadre_operacion' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'tradeIn', 'dates']
    when 'cierre_operacion' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'tradeIn', 'payments', 'dates']
    when 'cierre_ventas' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'tradeIn', 'payments', 'dates']
    when 'declaracion_depositos_cliente' then p_scopes && array['parties', 'pricing', 'payments', 'dates']
    when 'evidencia_comprobante_deposito' then p_scopes && array['payments']
    when 'reconocimiento_descuento' then p_scopes && array['parties', 'pricing', 'dates']
    when 'reconocimiento_operacion' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'dates']
    when 'contrato_venta_vehiculo' then p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'warranty', 'tradeIn', 'dates']
    when 'contrato_garantia_mobiliaria' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'pagare_notarial' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'pagare_notarial_con_descripcion' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'pagare_notarial_sin_descripcion' then p_scopes && array['financing', 'dates']
    when 'declaracion_jurada_terminos_adquisicion' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'carta_aprobacion_prestamo' then p_scopes && array['parties', 'vehicle', 'financing', 'dates']
    when 'carta_autorizacion_deposito' then p_scopes && array['parties', 'financing', 'dates']
    when 'autorizacion_venta_vehiculo_recibido' then p_scopes && array['parties', 'tradeIn', 'dates']
    when 'venta_firmada_vehiculo_recibido' then p_scopes && array['parties', 'tradeIn', 'dates']
    when 'conduce_vehiculo_recibido' then p_scopes && array['parties', 'tradeIn', 'dates']
    when 'pagare_notarial_monto_vehiculo_recibido' then p_scopes && array['parties', 'tradeIn', 'dates']
    else p_scopes && array['parties', 'vehicle', 'pricing', 'financing', 'tradeIn', 'dates']
  end;
$sql$;

create or replace function public.trg_payments_invalidate_compliance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_rec_order_id uuid;
  v_old_rec_order_id uuid;
begin
  if tg_op = 'UPDATE' then
    if new.amount is not distinct from old.amount
       and new.currency is not distinct from old.currency
       and new.date is not distinct from old.date
       and new.method is not distinct from old.method
       and new.note is not distinct from old.note
       and new.record_status is not distinct from old.record_status
       and new.sale_order_id is not distinct from old.sale_order_id
       and new.receivable_id is not distinct from old.receivable_id then
      return new;
    end if;
  end if;

  if tg_op in ('INSERT', 'UPDATE') then
    if new.sale_order_id is not null then
      perform public.mark_sale_document_compliance_stale(
        new.dealer_id,
        new.sale_order_id,
        array['payments'],
        'Movimientos de pago modificados'
      );
    end if;
    if new.receivable_id is not null then
      select r.sale_order_id into v_rec_order_id
      from public.receivables r
      where r.id = new.receivable_id and r.dealer_id = new.dealer_id;
      if v_rec_order_id is not null and v_rec_order_id is distinct from new.sale_order_id then
        perform public.mark_sale_document_compliance_stale(
          new.dealer_id,
          v_rec_order_id,
          array['payments'],
          'Movimientos de pago modificados'
        );
      end if;
    end if;
  end if;

  if tg_op in ('DELETE', 'UPDATE') then
    if old.sale_order_id is not null
       and (tg_op = 'DELETE' or old.sale_order_id is distinct from new.sale_order_id) then
      perform public.mark_sale_document_compliance_stale(
        old.dealer_id,
        old.sale_order_id,
        array['payments'],
        'Vínculo o estado de pago modificado'
      );
    end if;
    if old.receivable_id is not null
       and (tg_op = 'DELETE' or old.receivable_id is distinct from new.receivable_id) then
      select r.sale_order_id into v_old_rec_order_id
      from public.receivables r
      where r.id = old.receivable_id and r.dealer_id = old.dealer_id;
      if v_old_rec_order_id is not null
         and v_old_rec_order_id is distinct from old.sale_order_id
         and v_old_rec_order_id is distinct from v_rec_order_id then
        perform public.mark_sale_document_compliance_stale(
          old.dealer_id,
          v_old_rec_order_id,
          array['payments'],
          'Vínculo o estado de pago modificado'
        );
      end if;
    end if;
  end if;

  return coalesce(new, old);
end;
$function$;

drop trigger if exists payments_invalidate_compliance on public.payments;
create trigger payments_invalidate_compliance
after insert or update or delete on public.payments
for each row execute function public.trg_payments_invalidate_compliance();

revoke all on function public.trg_payments_invalidate_compliance() from public, anon, authenticated;
