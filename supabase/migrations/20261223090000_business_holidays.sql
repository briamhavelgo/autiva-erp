-- Calendario de feriados para contar días hábiles (plazo del ROS: 5 días hábiles, art. 36; reporte estadístico a la
-- DGII: 15 días hábiles del mes siguiente, art. 30, de la Norma General DGII 02-2018).
--
-- Una fila sin concesionario (dealer_id null) es un feriado oficial que vale para todos; una fila con concesionario es
-- un día no laborable que ese concesionario agregó (por ejemplo, uno decretado después de publicar el calendario).
-- Las fechas son las del día efectivamente no laborable: la Ley 139-97 traslada al lunes algunos feriados, pero el
-- Ministerio de Trabajo publica cada año el resultado y a veces hace excepciones, así que no se calculan con una regla.

create table public.business_holidays (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid references public.dealers (id) on delete cascade,
  holiday_on date not null check (holiday_on between date '2000-01-01' and date '2100-12-31'),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  -- Fecha original del feriado cuando se trasladó (informativa).
  original_on date,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index business_holidays_official_unique on public.business_holidays (holiday_on) where dealer_id is null;
create unique index business_holidays_dealer_unique on public.business_holidays (dealer_id, holiday_on) where dealer_id is not null;

alter table public.business_holidays enable row level security;
revoke all on table public.business_holidays from public, anon, authenticated, service_role;
grant select on table public.business_holidays to authenticated;
grant all on table public.business_holidays to service_role;

-- Los feriados no son datos sensibles: los lee cualquier usuario del concesionario (los oficiales y los propios). Agregar
-- o quitar días propios lo hace el servidor con la clave de servicio, después de validar el rol.
create policy business_holidays_select
  on public.business_holidays for select to authenticated
  using (dealer_id is null or dealer_id = (select public.current_dealer_id()));

-- Calendario oficial de la República Dominicana (Ministerio de Trabajo), 2026 y 2027. Se cargan las fechas efectivas,
-- incluidas las que caen en fin de semana, que no se trasladan.
insert into public.business_holidays (holiday_on, name, original_on) values
  ('2026-01-01', 'Año Nuevo', null),
  ('2026-01-05', 'Día de los Santos Reyes', '2026-01-06'),
  ('2026-01-21', 'Día de Nuestra Señora de la Altagracia', null),
  ('2026-01-26', 'Natalicio de Juan Pablo Duarte', null),
  ('2026-02-27', 'Día de la Independencia Nacional', null),
  ('2026-04-03', 'Viernes Santo', null),
  ('2026-05-04', 'Día del Trabajo', '2026-05-01'),
  ('2026-06-04', 'Corpus Christi', null),
  ('2026-08-16', 'Día de la Restauración', null),
  ('2026-09-24', 'Día de Nuestra Señora de las Mercedes', null),
  ('2026-11-09', 'Día de la Constitución', '2026-11-06'),
  ('2026-12-25', 'Navidad', null),
  ('2027-01-01', 'Año Nuevo', null),
  ('2027-01-04', 'Día de los Santos Reyes', '2027-01-06'),
  ('2027-01-21', 'Día de Nuestra Señora de la Altagracia', null),
  ('2027-01-25', 'Natalicio de Juan Pablo Duarte', '2027-01-26'),
  ('2027-02-27', 'Día de la Independencia Nacional', null),
  ('2027-03-26', 'Viernes Santo', null),
  ('2027-05-01', 'Día del Trabajo', null),
  ('2027-05-27', 'Corpus Christi', null),
  ('2027-08-16', 'Día de la Restauración', null),
  ('2027-09-24', 'Día de Nuestra Señora de las Mercedes', null),
  ('2027-11-06', 'Día de la Constitución', null),
  ('2027-12-25', 'Navidad', null)
on conflict do nothing;

comment on table public.business_holidays is
  'Feriados para contar días hábiles. dealer_id null = oficial para todos; con dealer_id = día no laborable propio del concesionario.';
