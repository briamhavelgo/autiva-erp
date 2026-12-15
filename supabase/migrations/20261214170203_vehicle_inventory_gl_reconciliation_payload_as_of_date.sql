create function public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(
  p_dealer_id uuid,
  p_cut_date date
)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select pg_catalog.jsonb_build_object(
    'row_count', count(*),
    'lines', coalesce(
      pg_catalog.jsonb_agg(
        pg_catalog.to_jsonb(gl)
        order by gl.entry_date, gl.entry_id, gl.journal_line_id
      ),
      '[]'::pg_catalog.jsonb
    )
  )
  from public.get_vehicle_inventory_gl_reconciliation_as_of_date(
    p_dealer_id,
    p_cut_date
  ) as gl;
$function$;

revoke all on function public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(uuid, date)
  from public, anon;
grant execute on function public.get_vehicle_inventory_gl_reconciliation_payload_as_of_date(uuid, date)
  to authenticated, service_role;
