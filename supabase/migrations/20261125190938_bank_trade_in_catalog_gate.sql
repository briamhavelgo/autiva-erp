-- Las cuatro evidencias de permuta solo bloquean si el catálogo efectivo las activa
-- para el contexto bancario con permuta; las demás modalidades conservan su gate.
do $migration$
declare
  v_definition text := pg_get_functiondef(
    'public.validate_sale_order_documents_without_exceptions(uuid, uuid, text)'::regprocedure
  );
  v_old text := $old$
  select coalesce(array_agg(distinct code order by code), array[]::text[])
    into v_missing_codes
  from unnest(v_missing_codes) as missing(code);
$old$;
  v_new text := $new$
  select coalesce(array_agg(distinct code order by code), array[]::text[])
    into v_missing_codes
  from unnest(v_missing_codes) as missing(code);

  v_missing_codes := array(
    select missing.code
    from unnest(v_missing_codes) as missing(code)
    where missing.code not in (
      'autorizacion_venta_vehiculo_recibido',
      'venta_firmada_vehiculo_recibido',
      'conduce_vehiculo_recibido',
      'pagare_notarial_monto_vehiculo_recibido'
    )
    or (
      v_ctx->>'payment_mode' = 'bank'
      and coalesce((v_ctx->>'has_trade_in')::boolean, false)
      -- resolve_sale_operation_context includes voided history rows; only a current trade-in activates this gate.
      and exists (
        select 1
        from public.sale_trade_ins active_trade_in
        where active_trade_in.dealer_id = p_dealer_id
          and active_trade_in.sale_order_id = p_order_id
          and active_trade_in.status = 'active'
      )
      and exists (
        select 1
        from (
          select distinct on (dt.code)
            dt.code, dt.status, dt.process_code, dt.rules
          from public.document_templates dt
          where (dt.scope = 'dealer' and dt.dealer_id = p_dealer_id)
             or (dt.scope = 'global' and dt.dealer_id is null)
          order by
            dt.code,
            case
              when dt.scope = 'dealer' and (dt.status = 'active' or coalesce((dt.rules->>'disabled')::boolean, false)) then 0
              when dt.scope = 'global' and dt.status = 'active' then 1
              when dt.scope = 'dealer' then 2
              else 3
            end
        ) as effective_template
        where effective_template.code = missing.code
          and effective_template.status = 'active'
          and coalesce(effective_template.rules->>'stage', '') = p_stage
          and public.document_rule_applies(
            effective_template.process_code, effective_template.rules, v_ctx
          )
      )
    )
  );
$new$;
begin
  v_definition := replace(v_definition, E'\r\n', E'\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'La agregación vigente del gate documental cambió; ajustar la migración focalizada.';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;
