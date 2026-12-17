-- Registro de operaciones sospechosas (ROS) para el oficial de cumplimiento.
-- Base normativa: Norma General DGII 02-2018.
-- - Art. 13 e: el oficial de cumplimiento elabora los ROS y los remite a la UAF.
-- - Art. 36: el ROS se comunica a la UAF dentro de 5 días hábiles después de realizada o intentada la operación,
--   y se resguarda con medidas de seguridad y confidencialidad.
-- - Art. 37 y 38: señales de alerta; art. 40: cliente en el listado de terroristas del Consejo de Seguridad de la ONU.
-- - Art. 39: no se puede revelar al cliente ni a terceros que se examina una operación por sospecha ni que se
--   remitió información a la UAF.
-- - Art. 30: reporte estadístico mensual a la DGII (cantidad, monto, oficinas y fechas, sin datos de los ROS).
-- - Art. 33: conservación 10 años.
--
-- Por el art. 39 esta tabla NO la lee quien anota la sospecha ni el resto del personal: solo el dueño y el
-- administrador (quienes ejercen de oficial). Se escribe únicamente desde el servidor. El sistema no envía nada a la
-- UAF: deja constancia de lo que decide y reporta el oficial.

create table public.suspicious_operation_cases (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  customer_id uuid not null,
  sale_order_id uuid,
  -- Oficina donde se verificó la operación (art. 30 c). Sale de la orden de venta cuando la hay.
  branch_id uuid references public.branches (id) on delete set null,
  -- Claves de las señales de alerta marcadas (catálogo en la aplicación: art. 38, art. 40 y «otra»).
  signals text[] not null default '{}',
  description text not null check (char_length(btrim(description)) between 10 and 2000),
  -- Fecha de la operación realizada o intentada: desde ella corre el plazo de 5 días hábiles.
  operation_on date not null,
  attempted boolean not null default false,
  amount numeric(16, 2) check (amount is null or amount >= 0),
  currency text check (currency is null or currency in ('DOP', 'USD')),
  -- open: anotada, falta decidir. reported: se remitió el ROS a la UAF. dismissed: el oficial la analizó y no se reporta.
  status text not null default 'open' check (status in ('open', 'reported', 'dismissed')),
  analysis text check (analysis is null or char_length(btrim(analysis)) between 2 and 2000),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  reported_on date,
  -- Número o referencia del acuse que entrega la UAF.
  reference text check (reference is null or char_length(btrim(reference)) between 1 and 120),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suspicious_cases_amount_currency check ((amount is null) = (currency is null)),
  -- Un caso no se pierde al borrar el cliente o la orden: la Norma obliga a conservarlo 10 años.
  constraint suspicious_cases_customer_fkey
    foreign key (dealer_id, customer_id) references public.customers (dealer_id, id) on delete restrict,
  constraint suspicious_cases_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete restrict,
  constraint suspicious_cases_decision check (
    (status = 'open' and decided_at is null and reported_on is null and reference is null)
    or (status = 'reported' and decided_at is not null and reported_on is not null and analysis is not null)
    or (status = 'dismissed' and decided_at is not null and reported_on is null and reference is null and analysis is not null)
  )
);

create index suspicious_cases_dealer_status_idx on public.suspicious_operation_cases (dealer_id, status, operation_on);
create index suspicious_cases_customer_idx on public.suspicious_operation_cases (dealer_id, customer_id);

create trigger suspicious_operation_cases_updated before update on public.suspicious_operation_cases
  for each row execute function public.set_updated_at();

-- Un ROS ya remitido a la UAF no se vuelve a abrir ni se descarta: solo se corrigen sus datos.
create function public.guard_suspicious_case_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'reported' and new.status <> 'reported' then
    raise exception 'Un reporte de operación sospechosa ya enviado no se puede reabrir ni descartar' using errcode = '23514';
  end if;
  if new.dealer_id <> old.dealer_id or new.customer_id <> old.customer_id then
    raise exception 'El caso no se puede pasar a otro cliente ni concesionario' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_suspicious_case_update() from public, anon, authenticated, service_role;

create trigger suspicious_cases_guard_update before update on public.suspicious_operation_cases
  for each row execute function public.guard_suspicious_case_update();

alter table public.suspicious_operation_cases enable row level security;
revoke all on table public.suspicious_operation_cases from public, anon, authenticated, service_role;
grant select on table public.suspicious_operation_cases to authenticated;
-- Sin permiso de borrado: la Norma obliga a conservar el caso y su análisis.
grant select, insert, update on table public.suspicious_operation_cases to service_role;

-- Art. 39: solo quien ejerce de oficial lee los casos. Ni siquiera quien los anotó.
create policy suspicious_operation_cases_select
  on public.suspicious_operation_cases for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin']))
  );
