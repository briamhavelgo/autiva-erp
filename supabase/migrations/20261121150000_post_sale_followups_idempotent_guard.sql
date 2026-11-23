-- Re-aplica el esquema de seguimiento posventa solo si faltan ambas tablas.
-- Las bases con las tablas existentes no reciben cambios de esta migración.
do $guard$
begin
  if to_regclass('public.post_sale_followups') is null
     and to_regclass('public.post_sale_followup_attempts') is null then
    execute $migration$
-- Seguimiento al cliente después de la entrega (respuestas del negocio, 2026-11-18, sección E).
-- Se contacta al cliente a los 30 días de la entrega; lo hace servicio al cliente con una encuesta de cuatro preguntas.
-- Si el cliente no contesta se reintenta 2 veces: son 3 intentos en total y luego el caso queda como "sin contacto".

create table if not exists public.post_sale_followups (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  sale_order_id uuid not null,
  customer_id uuid,
  -- Servicio al cliente no lee las ventas: el número de venta y el vehículo se copian al nacer el seguimiento.
  order_no text not null,
  vehicle_label text,
  due_date date not null,
  status text not null default 'pending' check (status in ('pending', 'completed', 'unreachable')),
  attempts_count smallint not null default 0 check (attempts_count between 0 and 3),
  -- Encuesta: ¿cómo ha sido su experiencia de compra?, ¿el vehículo ha presentado alguna falla mecánica (cuál y si se
  -- reportó al departamento correspondiente)?, ¿el tiempo de respuesta fue satisfactorio?, sugerencias y recomendaciones.
  experience_comment text check (experience_comment is null or char_length(btrim(experience_comment)) between 1 and 2000),
  had_mechanical_failure boolean,
  failure_details text check (failure_details is null or char_length(btrim(failure_details)) between 1 and 2000),
  failure_reported boolean,
  response_time_ok boolean,
  suggestions text check (suggestions is null or char_length(btrim(suggestions)) between 1 and 2000),
  completed_at timestamptz,
  completed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint post_sale_followups_same_dealer_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete restrict,
  constraint post_sale_followups_dealer_id_id_unique unique (dealer_id, id),
  constraint post_sale_followups_one_per_order unique (dealer_id, sale_order_id),
  constraint post_sale_followups_survey_complete check (
    status <> 'completed' or (
      experience_comment is not null and had_mechanical_failure is not null
      and response_time_ok is not null and completed_at is not null
      and (had_mechanical_failure = false or (failure_details is not null and failure_reported is not null))
    )
  )
);
create index if not exists post_sale_followups_pending_idx on public.post_sale_followups (dealer_id, due_date) where status = 'pending';

create table if not exists public.post_sale_followup_attempts (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  followup_id uuid not null,
  attempt_no smallint not null check (attempt_no between 1 and 3),
  outcome text not null check (outcome in ('answered', 'no_answer')),
  notes text check (notes is null or char_length(btrim(notes)) between 1 and 1000),
  attempted_by uuid references public.profiles (id) on delete set null default auth.uid(),
  attempted_at timestamptz not null default now(),
  constraint post_sale_followup_attempts_followup_fkey
    foreign key (dealer_id, followup_id) references public.post_sale_followups (dealer_id, id) on delete cascade,
  constraint post_sale_followup_attempts_unique_no unique (followup_id, attempt_no)
);

alter table public.post_sale_followups enable row level security;
alter table public.post_sale_followup_attempts enable row level security;
revoke all on table public.post_sale_followups, public.post_sale_followup_attempts from public, anon, authenticated, service_role;
-- Todo cambio pasa por record_followup_attempt(); los usuarios solo leen.
grant select on table public.post_sale_followups, public.post_sale_followup_attempts to authenticated;
grant all on table public.post_sale_followups, public.post_sale_followup_attempts to service_role;

create policy post_sale_followups_select on public.post_sale_followups for select to authenticated
  using (dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'service', 'sales'])));
create policy post_sale_followup_attempts_select on public.post_sale_followup_attempts for select to authenticated
  using (dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'service', 'sales'])));

-- Al autorizarse la entrega nace el seguimiento a 30 días.
create or replace function public.create_followup_for_delivery()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
begin
  select o.customer_id, o.order_no,
         nullif(btrim(concat_ws(' ', v.make, v.model, v.year::text)), '') as vehicle_label
  into v_order
  from public.sale_orders o
  left join public.vehicles v on v.id = o.vehicle_id and v.dealer_id = o.dealer_id
  where o.id = new.sale_order_id and o.dealer_id = new.dealer_id;

  insert into public.post_sale_followups (dealer_id, sale_order_id, customer_id, order_no, vehicle_label, due_date)
  values (new.dealer_id, new.sale_order_id, v_order.customer_id, v_order.order_no, v_order.vehicle_label,
          (new.delivered_at at time zone 'America/Santo_Domingo')::date + 30)
  on conflict (dealer_id, sale_order_id) do nothing;
  return null;
end;
$$;
revoke all on function public.create_followup_for_delivery() from public, anon, authenticated, service_role;

create trigger sale_deliveries_create_followup
  after update of authorized_at on public.sale_deliveries
  for each row
  when (old.authorized_at is null and new.authorized_at is not null)
  execute function public.create_followup_for_delivery();

-- Registra un intento de contacto. Si el cliente contestó, la encuesta se completa en el mismo acto; si no contestó
-- y es el tercer intento (el primero más dos reintentos), el seguimiento queda "sin contacto".
create or replace function public.record_followup_attempt(
  p_followup_id uuid,
  p_outcome text,
  p_notes text default null,
  p_survey jsonb default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dealer uuid := public.current_dealer_id();
  v_followup public.post_sale_followups;
  v_attempt smallint;
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_experience text;
  v_failure boolean;
  v_failure_details text;
  v_reported boolean;
  v_time_ok boolean;
  v_suggestions text;
begin
  if auth.uid() is null or v_dealer is null then
    raise exception 'Sin sesión' using errcode = '42501';
  end if;
  if not public.has_role(array['owner', 'admin', 'manager', 'service']) then
    raise exception 'Solo servicio al cliente y la gerencia registran el seguimiento' using errcode = '42501';
  end if;
  if p_outcome not in ('answered', 'no_answer') then
    raise exception 'Resultado del contacto inválido' using errcode = '23514';
  end if;

  select * into v_followup
  from public.post_sale_followups f
  where f.id = p_followup_id and f.dealer_id = v_dealer
  for update;
  if not found then
    raise exception 'El seguimiento no existe para este concesionario' using errcode = '23503';
  end if;
  if v_followup.status <> 'pending' then
    raise exception 'Este seguimiento ya está cerrado' using errcode = '23514';
  end if;
  if v_followup.due_date > (now() at time zone 'America/Santo_Domingo')::date then
    raise exception 'Todavía no toca contactar a este cliente (a partir del %)', to_char(v_followup.due_date, 'DD/MM/YYYY')
      using errcode = '23514';
  end if;

  v_attempt := v_followup.attempts_count + 1;
  insert into public.post_sale_followup_attempts (dealer_id, followup_id, attempt_no, outcome, notes)
  values (v_dealer, v_followup.id, v_attempt, p_outcome, v_notes);

  if p_outcome = 'no_answer' then
    update public.post_sale_followups
    set attempts_count = v_attempt,
        status = case when v_attempt >= 3 then 'unreachable' else 'pending' end,
        updated_at = pg_catalog.clock_timestamp()
    where id = v_followup.id;
    return case when v_attempt >= 3 then 'unreachable' else 'pending' end;
  end if;

  if p_survey is null then
    raise exception 'Completa la encuesta del cliente' using errcode = '23514';
  end if;
  v_experience := nullif(btrim(coalesce(p_survey ->> 'experience_comment', '')), '');
  v_failure_details := nullif(btrim(coalesce(p_survey ->> 'failure_details', '')), '');
  v_suggestions := nullif(btrim(coalesce(p_survey ->> 'suggestions', '')), '');
  v_failure := (p_survey ->> 'had_mechanical_failure')::boolean;
  v_reported := (p_survey ->> 'failure_reported')::boolean;
  v_time_ok := (p_survey ->> 'response_time_ok')::boolean;
  if v_experience is null then
    raise exception 'Indica cómo ha sido su experiencia de compra' using errcode = '23514';
  end if;
  if v_failure is null then
    raise exception 'Indica si el vehículo ha presentado alguna falla mecánica' using errcode = '23514';
  end if;
  if v_failure and (v_failure_details is null or v_reported is null) then
    raise exception 'Si hubo una falla, detalla cuál fue e indica si se reportó al departamento correspondiente' using errcode = '23514';
  end if;
  if v_time_ok is null then
    raise exception 'Indica si el tiempo de respuesta fue satisfactorio' using errcode = '23514';
  end if;

  update public.post_sale_followups
  set attempts_count = v_attempt,
      status = 'completed',
      experience_comment = v_experience,
      had_mechanical_failure = v_failure,
      failure_details = case when v_failure then v_failure_details end,
      failure_reported = case when v_failure then v_reported end,
      response_time_ok = v_time_ok,
      suggestions = v_suggestions,
      completed_at = pg_catalog.clock_timestamp(),
      completed_by = auth.uid(),
      updated_at = pg_catalog.clock_timestamp()
  where id = v_followup.id;
  return 'completed';
end;
$$;
revoke all on function public.record_followup_attempt(uuid, text, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_followup_attempt(uuid, text, text, jsonb) to authenticated;

-- Recupera seguimientos de entregas que fueron autorizadas antes de crear esta funcionalidad.
insert into public.post_sale_followups (dealer_id, sale_order_id, customer_id, order_no, vehicle_label, due_date)
select d.dealer_id, d.sale_order_id, o.customer_id, o.order_no,
       nullif(btrim(concat_ws(' ', v.make, v.model, v.year::text)), ''),
       (d.delivered_at at time zone 'America/Santo_Domingo')::date + 30
from public.sale_deliveries d
join public.sale_orders o on o.id = d.sale_order_id and o.dealer_id = d.dealer_id
left join public.vehicles v on v.id = o.vehicle_id and v.dealer_id = o.dealer_id
where d.authorized_at is not null
on conflict do nothing;
    $migration$;
  elsif to_regclass('public.post_sale_followups') is null
     or to_regclass('public.post_sale_followup_attempts') is null then
    raise exception 'Estado parcial: solo existe una de las tablas post_sale_followups / post_sale_followup_attempts; resuélvelo a mano antes de re-aplicar esta migración';
  end if;
end;
$guard$;
