create or replace function public.recover_failed_accounting_events(
  p_dealer_id uuid,
  p_limit integer default 25
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event_id uuid;
  v_entry_id uuid;
  v_batch_limit integer := coalesce(p_limit, 25);
  v_failed_at_start integer;
  v_attempted integer := 0;
  v_recovered integer := 0;
  v_skipped_concurrent integer := 0;
  v_still_failed integer;
begin
  if p_dealer_id is null or not exists (
    select 1 from public.dealers where id = p_dealer_id
  ) then
    raise exception 'Concesionario no encontrado.' using errcode = '22023';
  end if;

  if v_batch_limit < 1 or v_batch_limit > 50 then
    raise exception 'El límite debe estar entre 1 y 50.' using errcode = '22023';
  end if;

  select count(*)::integer into v_failed_at_start
  from public.accounting_event_outbox
  where dealer_id = p_dealer_id and status = 'failed';

  if not pg_try_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0)) then
    return jsonb_build_object(
      'failed_at_start', v_failed_at_start,
      'attempted', 0,
      'recovered', 0,
      'still_failed', v_failed_at_start,
      'not_attempted_limit', 0,
      'skipped_concurrent', v_failed_at_start,
      'batch_limit', v_batch_limit
    );
  end if;

  for v_event_id in
    select id
    from public.accounting_event_outbox
    where dealer_id = p_dealer_id and status = 'failed'
    order by updated_at, created_at, id
    limit v_batch_limit
    for update skip locked
  loop
    v_attempted := v_attempted + 1;
    v_entry_id := public.process_accounting_event(v_event_id);
    if v_entry_id is not null then
      v_recovered := v_recovered + 1;
    end if;
  end loop;

  v_skipped_concurrent := greatest(least(v_failed_at_start, v_batch_limit) - v_attempted, 0);

  select count(*)::integer into v_still_failed
  from public.accounting_event_outbox
  where dealer_id = p_dealer_id and status = 'failed';

  return jsonb_build_object(
    'failed_at_start', v_failed_at_start,
    'attempted', v_attempted,
    'recovered', v_recovered,
    'still_failed', v_still_failed,
    'not_attempted_limit', greatest(v_failed_at_start - least(v_failed_at_start, v_batch_limit), 0),
    'skipped_concurrent', v_skipped_concurrent,
    'batch_limit', v_batch_limit
  );
end;
$function$;

revoke all on function public.recover_failed_accounting_events(uuid, integer) from public, anon, authenticated;
grant execute on function public.recover_failed_accounting_events(uuid, integer) to service_role;
