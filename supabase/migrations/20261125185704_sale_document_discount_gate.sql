-- El reconocimiento de descuento solo aplica si la venta persistió descuento
-- y su modalidad base no es financiamiento interno.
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

  if not coalesce((v_order.operation_context->>'has_discount')::boolean, false)
     or public.resolve_sale_document_modalities(p_order_id, p_dealer_id)->>'base' = 'financing'
     or not (v_modalities && array['bank_cash', 'bank', 'bank_additional']) then
    v_missing_codes := array(
      select code from unnest(v_missing_codes) as missing(code)
      where code <> 'reconocimiento_descuento'
    );
  end if;
$new$;
begin
  -- Match against the effective validator, failing closed if its aggregation changed.
  v_definition := replace(v_definition, E'\r\n', E'\n');
  if position(v_old in v_definition) = 0 then
    raise exception 'La agregación vigente del gate documental cambió; ajustar la migración focalizada.';
  end if;
  execute replace(v_definition, v_old, v_new);
end;
$migration$;
