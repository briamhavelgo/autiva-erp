create extension if not exists pgtap with schema extensions;
create extension if not exists dblink with schema extensions;

select plan(57);

create temp table vcudc_ids as
select
  'c1710000-0000-4000-8000-000000000001'::uuid as dealer_id,
  'c1710000-0000-4000-8000-000000000011'::uuid as actor_id,
  'c1710000-0000-4000-8000-000000000021'::uuid as vehicle_id,
  'c1710000-0000-4000-8000-000000000031'::uuid as document_id,
  'c1710000-0000-4000-8000-000000000041'::uuid as component_id,
  'c1710000-0000-4000-8000-000000000032'::uuid as race_document_id,
  'c1710000-0000-4000-8000-000000000042'::uuid as race_component_id,
  'c1710000-0000-4000-8000-000000000033'::uuid as duel_document_id,
  'c1710000-0000-4000-8000-000000000043'::uuid as duel_component_id;

insert into public.dealers (id, name, slug, status)
select dealer_id, 'Cost Unlink Concurrency', 'cost-unlink-concurrency-16', 'active'
from vcudc_ids;

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  phone_change_token, email_change_token_current, reauthentication_token,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
)
select
  '00000000-0000-0000-0000-000000000000', actor_id, 'authenticated', 'authenticated',
  'cost-unlink-concurrency@example.test', '', now(), '', '', '', '', '', '', '',
  '{"provider":"email","providers":["email"]}', '{"full_name":"Cost Unlink Concurrency"}', now(), now()
from vcudc_ids;

select set_config('autiva.bypass_profile_trigger', 'true', false);
update public.profiles p
set dealer_id = i.dealer_id, role = 'finance'
from vcudc_ids i
where p.id = i.actor_id;
select set_config('autiva.bypass_profile_trigger', 'false', false);

insert into public.vehicles (id, dealer_id, stock_no, vin, make, model, year, source, status)
select vehicle_id, dealer_id, 'STK-UNLINK-CONCURRENCY', '1HGBH41JXMN109138',
  'Honda', 'Civic', 2023, 'dealer_purchase', 'available'
from vcudc_ids;

insert into public.supplier_tax_documents (
  id, dealer_id, supplier_name, supplier_document_type, supplier_document_enc,
  supplier_document_hash, ncf, issue_date, expense_type, amount_services, amount_goods,
  itbis_facturado, source_file_path, source_mime, currency, exchange_rate,
  default_payment_form, created_by
)
select document_id, dealer_id, 'Proveedor unlink concurrency', 1, 'enc-unlink-concurrency',
  'hash-unlink-concurrency', 'B0100000172', current_date, 2, 100, 0, 18,
  'c1710000/606/unlink-concurrency.pdf', 'application/pdf', 'DOP'::public.currency, 1, 4, actor_id
from vcudc_ids
union all
select race_document_id, dealer_id, 'Proveedor unlink vs void', 1, 'enc-unlink-void',
  'hash-unlink-void', 'B0100000173', current_date, 2, 100, 0, 18,
  'c1710000/606/unlink-void.pdf', 'application/pdf', 'DOP'::public.currency, 1, 4, actor_id
from vcudc_ids
union all
select duel_document_id, dealer_id, 'Proveedor resolution duel', 1, 'enc-resolution-duel',
  'hash-resolution-duel', 'B0100000174', current_date, 2, 100, 0, 18,
  'c1710000/606/resolution-duel.pdf', 'application/pdf', 'DOP'::public.currency, 1, 4, actor_id
from vcudc_ids;

insert into public.vehicle_cost_components (
  id, dealer_id, vehicle_id, concept, amount, currency, base_amount, capitalization,
  validation_status, accounting_status, supplier_tax_document_id
)
select component_id, dealer_id, vehicle_id, 'freight', 100, 'DOP'::public.currency, 100, 'capitalize',
  'validated', 'already_posted', document_id
from vcudc_ids
union all
select race_component_id, dealer_id, vehicle_id, 'repair', 100, 'DOP'::public.currency, 100, 'capitalize',
  'validated', 'already_posted', race_document_id
from vcudc_ids
union all
select duel_component_id, dealer_id, vehicle_id, 'insurance', 100, 'DOP'::public.currency, 100, 'capitalize',
  'validated', 'already_posted', duel_document_id
from vcudc_ids;

insert into public.accounting_event_outbox (
  dealer_id, event_type, source_type, source_id, entry_date, description, amounts, status,
  currency, vehicle_id, sale_order_id, invoice_id, last_error
)
select dealer_id, 'vehicle_cost_capitalized', 'vehicle_cost_component', component_id,
  current_date, 'Superseded unlink concurrency fixture', '{"inventory":100}'::jsonb,
  'superseded', 'DOP'::public.currency, vehicle_id, null::uuid, null::uuid, null
from vcudc_ids
union all
select dealer_id, 'vehicle_cost_capitalized', 'vehicle_cost_component', race_component_id,
  current_date, 'Superseded unlink versus void fixture', '{"inventory":100}'::jsonb,
  'superseded', 'DOP'::public.currency, vehicle_id, null::uuid, null::uuid, null
from vcudc_ids
union all
select dealer_id, 'vehicle_cost_capitalized', 'vehicle_cost_component', duel_component_id,
  current_date, 'Superseded competing resolutions fixture', '{"inventory":100}'::jsonb,
  'superseded', 'DOP'::public.currency, vehicle_id, null::uuid, null::uuid, null
from vcudc_ids;

create function pg_temp.vcudc_conn(p_app text) returns text
language sql stable
as $$
  select format(
    'host=%s port=%s dbname=%s user=%s password=postgres application_name=%s',
    coalesce(host(inet_server_addr()), '127.0.0.1'),
    coalesce(inet_server_port(), 5432),
    current_database(), current_user, p_app
  )
$$;

create function pg_temp.vcudc_wait_for_advisory(p_app text, p_dealer_id uuid) returns boolean
language plpgsql
as $$
declare
  v_attempt integer;
  v_key bigint := hashtextextended(p_dealer_id::text || ':posting', 0);
begin
  for v_attempt in 1..1000 loop
    if exists (
      select 1 from pg_locks l
      join pg_stat_activity a on a.pid = l.pid
      where a.application_name = p_app and not l.granted
        and l.locktype = 'advisory' and l.objsubid = 1
        and l.classid::bigint = ((v_key >> 32) & 4294967295)
        and l.objid::bigint = (v_key & 4294967295)
    ) then
      return true;
    end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end;
$$;

create function pg_temp.vcudc_row_is_free(p_conn text, p_table text, p_id uuid) returns boolean
language plpgsql
as $$
begin
  if p_table not in ('supplier_tax_documents', 'vehicle_cost_components', 'accounting_event_outbox') then
    raise exception 'unsupported probe table';
  end if;
  perform t.id from dblink(p_conn, format(
    'select id from public.%I where id = %L::uuid for update nowait', p_table, p_id
  )) as t(id uuid);
  return true;
exception when others then
  return false;
end;
$$;

create function pg_temp.vcudc_wait_for_result(p_conn text) returns boolean
language plpgsql
as $$
declare
  v_attempt integer;
begin
  for v_attempt in 1..2000 loop
    if dblink_is_busy(p_conn) = 0 then
      return true;
    end if;
    perform pg_sleep(0.01);
  end loop;
  return false;
end;
$$;

create temp table vcudc_result (
  operation text not null,
  did_error boolean not null,
  sqlstate text,
  result jsonb,
  message text
);
create function pg_temp.vcudc_capture_result(p_conn text, p_operation text) returns void
language plpgsql
as $$
declare
  v_result jsonb;
  v_state text;
  v_message text;
begin
  begin
    select t.result into v_result
    from dblink_get_result(p_conn) as t(result jsonb);
    insert into vcudc_result (operation, did_error, result)
    values (p_operation, false, v_result);
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    insert into vcudc_result (operation, did_error, sqlstate, message)
    values (p_operation, true, v_state, v_message);
  end;
  perform 1 from dblink_get_result(p_conn, false) as t(result jsonb);
end;
$$;

select is(dblink_connect('vcudc_contender', pg_temp.vcudc_conn('vcudc_contender')),
  'OK', 'la sesión contender conecta');
select is(dblink_connect('vcudc_holder', pg_temp.vcudc_conn('vcudc_holder')),
  'OK', 'la sesión holder conecta');
select is(dblink_connect('vcudc_probe', pg_temp.vcudc_conn('vcudc_probe')),
  'OK', 'la sesión probe conecta');
select is(dblink_exec('vcudc_contender', 'set request.jwt.claims = ''{"role":"service_role"}'''),
  'SET', 'el contender usa service_role');
select is(dblink_exec('vcudc_probe', 'set request.jwt.claims = ''{"role":"service_role"}'''),
  'SET', 'el probe puede invocar RPCs como service_role');
select is(dblink_exec('vcudc_contender', 'set lock_timeout = ''10s'''),
  'SET', 'el contender tiene lock_timeout acotado');
select is(dblink_exec('vcudc_contender', 'set statement_timeout = ''20s'''),
  'SET', 'el contender tiene statement_timeout acotado');
select is(dblink_exec('vcudc_probe', 'set statement_timeout = ''10s'''),
  'SET', 'el probe tiene statement_timeout acotado');
select is(dblink_exec('vcudc_probe', 'set lock_timeout = ''10s'''),
  'SET', 'el probe tiene lock_timeout acotado');

select is(dblink_exec('vcudc_holder', 'begin'), 'BEGIN', 'el holder abre transacción');
select is(
  (select t.locked from vcudc_ids i, dblink('vcudc_holder', format(
    'select pg_advisory_xact_lock(hashtextextended(%L::text || '':posting'', 0))::text',
    i.dealer_id
  )) as t(locked text)),
  ''::text,
  'el holder toma :posting antes de cualquier fila'
);
select is(dblink_exec('vcudc_probe', 'begin'), 'BEGIN', 'el probe abre una transacción independiente');
select is(
  (select dblink_send_query('vcudc_contender', format(
    'select public.resolve_vehicle_cost_supplier_document_link(%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::text)',
    dealer_id, actor_id, component_id, vehicle_id, document_id, 'unlink de concurrencia'
  )) from vcudc_ids),
  1,
  'el RPC real de unlink se despacha asincrónicamente'
);
select ok(pg_temp.vcudc_wait_for_advisory('vcudc_contender', (select dealer_id from vcudc_ids)),
  'el contender está esperando el lock :posting del holder');
select ok(pg_temp.vcudc_row_is_free('vcudc_probe', 'supplier_tax_documents',
  (select document_id from vcudc_ids)), 'la factura sigue libre mientras el RPC espera');
select ok(pg_temp.vcudc_row_is_free('vcudc_probe', 'vehicle_cost_components',
  (select component_id from vcudc_ids)), 'el componente sigue libre mientras el RPC espera');
select ok(pg_temp.vcudc_row_is_free('vcudc_probe', 'accounting_event_outbox',
  (select id from public.accounting_event_outbox
   where dealer_id = (select dealer_id from vcudc_ids)
     and source_type = 'vehicle_cost_component'
     and source_id = (select component_id from vcudc_ids))),
  'el evento sigue libre mientras el RPC espera');
select is(dblink_exec('vcudc_probe', 'rollback'), 'ROLLBACK', 'el probe libera sus locks');
select is(dblink_exec('vcudc_holder', 'commit'), 'COMMIT', 'el holder libera :posting');
select ok(pg_temp.vcudc_wait_for_result('vcudc_contender'),
  'el RPC termina después de liberar :posting');
select pg_temp.vcudc_capture_result('vcudc_contender', 'initial_unlink');
select is((select count(*)::integer from vcudc_result where not did_error), 1,
  'el RPC termina exitosamente, sin deadlock ni error remoto');
select is((select result from vcudc_result where operation = 'initial_unlink' and not did_error),
  jsonb_build_object(
    'component_id', (select component_id from vcudc_ids),
    'supplier_tax_document_id', (select document_id from vcudc_ids),
    'validation_status', 'pending',
    'accounting_status', 'pending',
    'reservation_released', true
  ),
  'el resultado del RPC confirma unlink y liberación deterministas');
select is((select count(*)::integer from vcudc_result
           where operation = 'initial_unlink' and did_error), 0,
  'no se oculta SQLSTATE remoto');
select ok(
  (select validation_status = 'pending' and accounting_status = 'pending'
          and supplier_tax_document_id is null
   from public.vehicle_cost_components
   where dealer_id = (select dealer_id from vcudc_ids)
     and id = (select component_id from vcudc_ids))
  and not exists (
    select 1 from public.vehicle_cost_components
    where dealer_id = (select dealer_id from vcudc_ids)
      and supplier_tax_document_id = (select document_id from vcudc_ids)
  ),
  'el componente queda pendiente y la factura ya no tiene ningún vínculo activo'
);
select ok(
  (select record_status = 'active'
   from public.supplier_tax_documents
   where dealer_id = (select dealer_id from vcudc_ids)
     and id = (select document_id from vcudc_ids)),
  'la factura permanece activa tras ganar unlink'
);
select is(
  (select count(*)::integer from public.audit_logs
   where dealer_id = (select dealer_id from vcudc_ids)
     and entity = 'vehicle_cost_component'
     and entity_id = (select component_id::text from vcudc_ids)
     and actor_id = (select actor_id from vcudc_ids)
     and meta->>'decision' = 'unlink_supplier_document'
     and meta->>'reason' = 'unlink de concurrencia'),
  1,
  'la carrera deja una sola auditoría del unlink confirmado'
);

select is(dblink_exec('vcudc_holder', 'begin'), 'BEGIN',
  'el holder inicia la carrera unlink frente a void');
select is(
  (select t.locked from vcudc_ids i, dblink('vcudc_holder', format(
    'select pg_advisory_xact_lock(hashtextextended(%L::text || '':posting'', 0))::text',
    i.dealer_id
  )) as t(locked text)),
  ''::text,
  'el holder serializa unlink frente a void con :posting'
);
select is(
  (select dblink_send_query('vcudc_contender', format(
    'select public.resolve_vehicle_cost_supplier_document_link(%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::text)',
    dealer_id, actor_id, race_component_id, vehicle_id, race_document_id, 'unlink concurrente con void'
  )) from vcudc_ids),
  1,
  'el unlink real se despacha frente a void'
);
select is(
  (select dblink_send_query('vcudc_probe', format(
    'with void_result as materialized (select public.void_supplier_tax_document(%L::uuid,%L::uuid,%L::uuid,%L::text)) select ''{"voided":true}''::jsonb from void_result',
    race_document_id, dealer_id, actor_id, 'anulacion tras unlink'
  )) from vcudc_ids),
  1,
  'la anulación real se despacha frente a unlink'
);
select ok(pg_temp.vcudc_wait_for_advisory('vcudc_contender', (select dealer_id from vcudc_ids)),
  'unlink espera :posting antes de leer o bloquear filas');
select ok(pg_temp.vcudc_wait_for_advisory('vcudc_probe', (select dealer_id from vcudc_ids)),
  'void espera :posting antes de leer o bloquear filas');
select ok(pg_temp.vcudc_row_is_free(pg_temp.vcudc_conn('vcudc_race_probe'), 'supplier_tax_documents',
  (select race_document_id from vcudc_ids)),
  'la factura permanece libre mientras ambos RPC esperan');
select ok(pg_temp.vcudc_row_is_free(pg_temp.vcudc_conn('vcudc_race_probe'), 'vehicle_cost_components',
  (select race_component_id from vcudc_ids)),
  'el componente permanece libre mientras ambos RPC esperan');
select is(dblink_exec('vcudc_holder', 'commit'), 'COMMIT',
  'el holder libera :posting para la carrera unlink/void');
select ok(pg_temp.vcudc_wait_for_result('vcudc_contender'),
  'el unlink de la carrera termina');
select ok(pg_temp.vcudc_wait_for_result('vcudc_probe'),
  'el void de la carrera termina');
select pg_temp.vcudc_capture_result('vcudc_contender', 'race_unlink');
select pg_temp.vcudc_capture_result('vcudc_probe', 'race_void');
select is((select count(*)::integer from vcudc_result
           where operation = 'race_unlink' and not did_error), 1,
  'unlink gana o sigue al bloqueo de void y se confirma exactamente una vez');
select ok(
  (select (not did_error and result = '{"voided":true}'::jsonb)
       or (did_error and sqlstate = '23514'
           and message like 'No se puede anular la factura 606:%')
   from vcudc_result where operation = 'race_void'),
  'void solo tiene éxito después de unlink o falla por vínculo activo con SQLSTATE 23514'
);
select ok(
  not exists (
    select 1
    from public.supplier_tax_documents d
    join public.vehicle_cost_components c
      on c.dealer_id = d.dealer_id and c.supplier_tax_document_id = d.id
    where d.dealer_id = (select dealer_id from vcudc_ids)
      and d.id = (select race_document_id from vcudc_ids)
      and d.record_status = 'voided'
  ),
  'la carrera nunca deja documento anulado con vínculo activo'
);
select is(
  (select count(*)::integer from public.audit_logs
   where dealer_id = (select dealer_id from vcudc_ids)
     and entity = 'vehicle_cost_component'
     and entity_id = (select race_component_id::text from vcudc_ids)
     and meta->>'decision' = 'unlink_supplier_document'),
  1,
  'unlink frente a void produce una sola auditoría de resolución'
);

select is(dblink_exec('vcudc_holder', 'begin'), 'BEGIN',
  'el holder inicia la carrera de dos resoluciones');
select is(
  (select t.locked from vcudc_ids i, dblink('vcudc_holder', format(
    'select pg_advisory_xact_lock(hashtextextended(%L::text || '':posting'', 0))::text',
    i.dealer_id
  )) as t(locked text)),
  ''::text,
  'el holder toma :posting antes de las dos resoluciones'
);
select is(
  (select dblink_send_query('vcudc_contender', format(
    'select public.resolve_vehicle_cost_supplier_document_link(%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::text)',
     dealer_id, actor_id, duel_component_id, vehicle_id, duel_document_id, 'primera resolución concurrente'
  )) from vcudc_ids),
  1,
  'primera resolución real se despacha asincrónicamente'
);
select is(
  (select dblink_send_query('vcudc_probe', format(
    'select public.resolve_vehicle_cost_supplier_document_link(%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::text)',
     dealer_id, actor_id, duel_component_id, vehicle_id, duel_document_id, 'segunda resolución concurrente'
  )) from vcudc_ids),
  1,
  'segunda resolución real se despacha asincrónicamente'
);
select ok(pg_temp.vcudc_wait_for_advisory('vcudc_contender', (select dealer_id from vcudc_ids)),
  'primera resolución espera :posting');
select ok(pg_temp.vcudc_wait_for_advisory('vcudc_probe', (select dealer_id from vcudc_ids)),
  'segunda resolución espera :posting');
select is(dblink_exec('vcudc_holder', 'commit'), 'COMMIT',
  'el holder libera :posting para las dos resoluciones');
select ok(pg_temp.vcudc_wait_for_result('vcudc_contender'),
  'primera resolución termina');
select ok(pg_temp.vcudc_wait_for_result('vcudc_probe'),
  'segunda resolución termina');
select pg_temp.vcudc_capture_result('vcudc_contender', 'duel_first');
select pg_temp.vcudc_capture_result('vcudc_probe', 'duel_second');
select is((select count(*)::integer from vcudc_result
           where operation in ('duel_first', 'duel_second') and not did_error), 1,
  'exactamente una resolución concurrente se confirma');
select ok(
  (select count(*) = 1 and min(sqlstate) = '23514'
           and min(message) like 'El vínculo del costo cambió%'
   from vcudc_result
   where operation in ('duel_first', 'duel_second') and did_error),
  'la resolución perdedora falla por vínculo ausente con SQLSTATE 23514'
);
select is(
  (select count(*)::integer from public.audit_logs
   where dealer_id = (select dealer_id from vcudc_ids)
     and entity = 'vehicle_cost_component'
     and entity_id = (select duel_component_id::text from vcudc_ids)
     and meta->>'decision' = 'unlink_supplier_document'),
  1,
  'dos RPC competidoras dejan una sola auditoría efectiva'
);
select ok(
  (select validation_status = 'pending' and accounting_status = 'pending'
          and supplier_tax_document_id is null
   from public.vehicle_cost_components
   where dealer_id = (select dealer_id from vcudc_ids)
     and id = (select duel_component_id from vcudc_ids)),
  'la resolución ganadora deja el componente pendiente y desligado'
);

select is(dblink_disconnect('vcudc_contender'), 'OK', 'el contender se desconecta');
select is(dblink_disconnect('vcudc_holder'), 'OK', 'el holder se desconecta');
select is(dblink_disconnect('vcudc_probe'), 'OK', 'el probe se desconecta');

begin;
select pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended((select dealer_id::text from vcudc_ids) || ':posting', 0)
);
alter table public.audit_logs disable trigger audit_logs_immutable;
alter table public.dealer_lead_stages disable trigger dealer_lead_stages_enforce_config;
alter table public.journal_entries disable trigger journal_entries_posted_no_delete;
alter table public.journal_lines disable trigger journal_lines_immutable;
delete from public.dealer_lead_stages where dealer_id = (select dealer_id from vcudc_ids);
delete from public.audit_logs where dealer_id = (select dealer_id from vcudc_ids);
delete from public.accounting_event_outbox where dealer_id = (select dealer_id from vcudc_ids);
delete from public.journal_lines where dealer_id = (select dealer_id from vcudc_ids);
delete from public.journal_entries
where dealer_id = (select dealer_id from vcudc_ids) and reversal_of is not null;
delete from public.journal_entries where dealer_id = (select dealer_id from vcudc_ids);
delete from public.vehicle_cost_components where dealer_id = (select dealer_id from vcudc_ids);
delete from public.supplier_tax_documents where dealer_id = (select dealer_id from vcudc_ids);
delete from public.vehicles where dealer_id = (select dealer_id from vcudc_ids);
alter table public.dealer_lead_stages enable trigger dealer_lead_stages_enforce_config;
delete from public.dealers where id = (select dealer_id from vcudc_ids);
delete from auth.users where id = (select actor_id from vcudc_ids);
alter table public.audit_logs enable trigger audit_logs_immutable;
alter table public.journal_lines enable trigger journal_lines_immutable;
alter table public.journal_entries enable trigger journal_entries_posted_no_delete;
commit;

select * from finish();
