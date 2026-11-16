do $migration$
declare
  v_legacy_rpc regprocedure := to_regprocedure(
    'public.create_sale_order_with_initial_payment_from_lead_with_quote_and(uuid,uuid,jsonb,uuid,text,uuid,uuid,uuid,uuid,jsonb)'
  );
begin
  if v_legacy_rpc is null then
    raise exception 'Expected the legacy CRM fee handoff RPC before renaming it';
  end if;

  execute format(
    'alter function %s rename to %I',
    v_legacy_rpc,
    'create_sale_order_from_lead_with_quote_and_fees'
  );
end;
$migration$;
