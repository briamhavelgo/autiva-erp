-- Cotización del CRM, paso 2: número de cotización por concesionario.
--
-- Formato COT-AAAA-NNNN, secuencial por concesionario y año (zona America/Santo_Domingo).
-- Se asigna en la base, en la misma transacción del INSERT, con el patrón del número de conduce
-- (CD-AAAA-NNNN): el contador se incrementa con un upsert que bloquea la fila hasta el commit,
-- así dos altas concurrentes del mismo concesionario se serializan y, si una transacción se
-- revierte, su incremento también: no quedan huecos por concurrencia.
-- El formato es provisional hasta que el negocio confirme cómo quiere numerar las cotizaciones.

create table public.lead_quote_counters (
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  year integer not null,
  last_value integer not null default 0 check (last_value >= 0),
  primary key (dealer_id, year)
);
alter table public.lead_quote_counters enable row level security;
revoke all on table public.lead_quote_counters from public, anon, authenticated, service_role;

alter table public.lead_vehicle_quotes add column quote_no text;

-- Numeración de las cotizaciones existentes, por orden de creación dentro de cada concesionario
-- y año. El disparador de inmutabilidad se desactiva solo durante este relleno.
alter table public.lead_vehicle_quotes disable trigger lead_vehicle_quotes_enforce_snapshot;

with numbered as (
  select
    id,
    extract(year from (created_at at time zone 'America/Santo_Domingo'))::integer as yr,
    row_number() over (
      partition by dealer_id, extract(year from (created_at at time zone 'America/Santo_Domingo'))
      order by created_at, id
    ) as n
  from public.lead_vehicle_quotes
  where quote_no is null
)
update public.lead_vehicle_quotes q
set quote_no = 'COT-' || numbered.yr::text || '-' || lpad(numbered.n::text, 4, '0')
from numbered
where q.id = numbered.id;

alter table public.lead_vehicle_quotes enable trigger lead_vehicle_quotes_enforce_snapshot;

insert into public.lead_quote_counters (dealer_id, year, last_value)
select dealer_id,
       extract(year from (created_at at time zone 'America/Santo_Domingo'))::integer,
       count(*)::integer
from public.lead_vehicle_quotes
group by 1, 2
on conflict (dealer_id, year) do update
  set last_value = greatest(public.lead_quote_counters.last_value, excluded.last_value);

alter table public.lead_vehicle_quotes alter column quote_no set not null;
alter table public.lead_vehicle_quotes
  add constraint lead_vehicle_quotes_quote_no_format
    check (quote_no ~ '^COT-[0-9]{4}-[0-9]{4,}$'),
  add constraint lead_vehicle_quotes_dealer_quote_no_key unique (dealer_id, quote_no);

create function public.generate_lead_quote_no(p_dealer uuid, p_at timestamptz)
returns text
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_year integer := extract(year from (p_at at time zone 'America/Santo_Domingo'))::integer;
  v_n integer;
  v_code text;
begin
  loop
    insert into public.lead_quote_counters as c (dealer_id, year, last_value)
    values (p_dealer, v_year, 1)
    on conflict (dealer_id, year) do update set last_value = c.last_value + 1
    returning c.last_value into v_n;

    v_code := 'COT-' || v_year::text || '-' || lpad(v_n::text, 4, '0');
    exit when not exists (
      select 1 from public.lead_vehicle_quotes
      where dealer_id = p_dealer and quote_no = v_code
    );
  end loop;
  return v_code;
end;
$function$;

revoke all on function public.generate_lead_quote_no(uuid, timestamptz)
  from public, anon, authenticated, service_role;

-- El número siempre lo asigna la base: un valor enviado por el cliente se descarta.
create function public.lead_vehicle_quotes_assign_quote_no()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  new.quote_no := public.generate_lead_quote_no(new.dealer_id, pg_catalog.clock_timestamp());
  return new;
end;
$function$;

revoke all on function public.lead_vehicle_quotes_assign_quote_no()
  from public, anon, authenticated, service_role;

create trigger lead_vehicle_quotes_assign_quote_no
  before insert on public.lead_vehicle_quotes
  for each row execute function public.lead_vehicle_quotes_assign_quote_no();
