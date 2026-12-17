-- Registro de capacitaciones en prevención de lavado de activos.
-- Base normativa: Norma General DGII 02-2018, art. 9.
-- - Programa de capacitación para funcionarios y empleados: difusión de la Norma a todo el personal; capacitación
--   general por lo menos una vez al año al personal de negocios, comercial y con contacto directo con el cliente;
--   capacitación especializada al oficial de cumplimiento por un mínimo de 12 horas anuales.
-- - Párrafo II: seminarios, charlas o conferencias, dentro o fuera de la institución, sobre los temas de la lista.
-- - Párrafo III: la información de las capacitaciones anuales debe estar a disposición de la DGII.
-- - Párrafo IV: quien capacita debe ser un experto acreditado (certificación, título o más de dos años de experiencia).
--
-- El sistema no da la capacitación: deja constancia de ella (fecha, tema, horas, capacitador y asistentes) y avisa
-- cuando el personal o el oficial no han completado el año. Las horas mínimas y los roles que cuentan como personal
-- son ajustes del concesionario; los valores por defecto son los de la Norma.
--
-- Las capacitaciones no se borran: se quitan con un motivo y quedan guardadas (es evidencia ante la DGII). Se lee con
-- RLS por concesionario y se escribe solo desde el servidor.

-- ------------------------------- ajustes por concesionario -------------------------------
alter table public.dealer_compliance_settings
  add column training_officer_min_hours numeric(5, 1) not null default 12
    check (training_officer_min_hours >= 0 and training_officer_min_hours <= 200),
  add column training_general_min_per_year smallint not null default 1
    check (training_general_min_per_year between 0 and 12),
  add column training_staff_roles text[] not null
    default array['owner', 'admin', 'manager', 'sales', 'finance', 'service']::text[]
    check (training_staff_roles <@ array['owner', 'admin', 'manager', 'sales', 'finance', 'service', 'mechanic', 'viewer']::text[]);

comment on column public.dealer_compliance_settings.training_officer_min_hours is
  'Horas anuales mínimas de capacitación especializada del oficial de cumplimiento (art. 9 c: 12).';
comment on column public.dealer_compliance_settings.training_general_min_per_year is
  'Capacitaciones generales mínimas por año para el personal (art. 9 b: una).';
comment on column public.dealer_compliance_settings.training_staff_roles is
  'Roles del personal que debe recibir la capacitación general: negocios, comercial y contacto con el cliente.';

-- ------------------------------- capacitaciones -------------------------------
create table public.compliance_trainings (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete restrict,
  held_on date not null,
  topic text not null check (char_length(btrim(topic)) between 3 and 200),
  -- general: para el personal (art. 9 b). specialized: para el oficial de cumplimiento (art. 9 c).
  kind text not null check (kind in ('general', 'specialized')),
  modality text not null check (modality in ('seminar', 'talk', 'conference', 'workshop', 'online')),
  location text not null check (location in ('internal', 'external')),
  hours numeric(4, 1) not null check (hours > 0 and hours <= 99),
  trainer_name text not null check (char_length(btrim(trainer_name)) between 2 and 160),
  -- Certificación, título o experiencia de más de dos años que acredita al capacitador (art. 9, párrafo IV).
  trainer_credential text not null check (char_length(btrim(trainer_credential)) between 3 and 300),
  -- Temas del párrafo II del art. 9.
  topics text[] not null default '{}'::text[]
    check (topics <@ array[
      'risk_awareness', 'ros', 'kyc', 'regulations', 'risk_management', 'typologies', 'terrorism_financing', 'other'
    ]::text[]),
  notes text check (notes is null or char_length(btrim(notes)) between 2 and 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references public.profiles (id) on delete set null,
  removal_reason text check (removal_reason is null or char_length(btrim(removal_reason)) between 5 and 300),
  constraint compliance_trainings_dealer_id_unique unique (dealer_id, id),
  constraint compliance_trainings_removal check ((removed_at is null) = (removal_reason is null))
);
create index compliance_trainings_dealer_date_idx on public.compliance_trainings (dealer_id, held_on desc);

-- Asistentes. Pueden ser usuarios del sistema o personas sin usuario (se escribe el nombre).
create table public.compliance_training_attendees (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null,
  training_id uuid not null,
  profile_id uuid references public.profiles (id) on delete set null,
  -- Nombre al momento de la capacitación: se conserva aunque la persona deje de ser usuaria.
  attendee_name text not null check (char_length(btrim(attendee_name)) between 2 and 160),
  created_at timestamptz not null default now(),
  constraint compliance_training_attendees_training_fkey
    foreign key (dealer_id, training_id) references public.compliance_trainings (dealer_id, id) on delete restrict
);
create unique index compliance_training_attendees_profile_unique
  on public.compliance_training_attendees (training_id, profile_id) where profile_id is not null;
create index compliance_training_attendees_profile_idx
  on public.compliance_training_attendees (dealer_id, profile_id) where profile_id is not null;

-- El usuario asistente debe ser del mismo concesionario que la capacitación.
create function public.check_training_attendee()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.profile_id is not null and not exists (
    select 1 from public.profiles p where p.id = new.profile_id and p.dealer_id = new.dealer_id
  ) then
    raise exception 'El asistente debe ser un usuario del mismo concesionario' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.check_training_attendee() from public, anon, authenticated, service_role;

create trigger compliance_training_attendees_check
  before insert or update of profile_id, dealer_id on public.compliance_training_attendees
  for each row execute function public.check_training_attendee();

-- Las capacitaciones y sus asistentes no se borran ni se reescriben: la constancia se quita con un motivo. De una
-- capacitación solo cambian los campos de la baja; de un asistente, nada.
create function public.compliance_training_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Las capacitaciones no se borran: se quitan con un motivo' using errcode = 'P0001';
  end if;
  if tg_table_name = 'compliance_training_attendees' then
    -- La referencia al usuario puede quedar nula si se elimina su cuenta; el nombre se conserva.
    if (new.id, new.dealer_id, new.training_id, new.attendee_name, new.created_at)
       is distinct from (old.id, old.dealer_id, old.training_id, old.attendee_name, old.created_at) then
      raise exception 'Los asistentes de una capacitación no se modifican' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if (new.id, new.dealer_id, new.held_on, new.topic, new.kind, new.modality, new.location, new.hours,
      new.trainer_name, new.trainer_credential, new.topics, new.notes, new.created_at)
     is distinct from (old.id, old.dealer_id, old.held_on, old.topic, old.kind, old.modality, old.location, old.hours,
      old.trainer_name, old.trainer_credential, old.topics, old.notes, old.created_at) then
    raise exception 'Los datos de una capacitación no se modifican: quítala con un motivo y regístrala de nuevo'
      using errcode = 'P0001';
  end if;
  -- Una capacitación quitada ya no cambia (la referencia a quien la creó o quitó puede quedar nula si se elimina su cuenta).
  if old.removed_at is not null
     and (new.removed_at, new.removal_reason) is distinct from (old.removed_at, old.removal_reason) then
    raise exception 'Una capacitación quitada no se modifica' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.compliance_training_guard() from public, anon, authenticated, service_role;

create trigger compliance_trainings_guard
  before update or delete on public.compliance_trainings
  for each row execute function public.compliance_training_guard();
create trigger compliance_training_attendees_guard
  before update or delete on public.compliance_training_attendees
  for each row execute function public.compliance_training_guard();

-- ------------------------------- permisos y RLS -------------------------------
alter table public.compliance_trainings enable row level security;
alter table public.compliance_training_attendees enable row level security;

revoke all on table public.compliance_trainings from public, anon, authenticated, service_role;
revoke all on table public.compliance_training_attendees from public, anon, authenticated, service_role;
grant select on table public.compliance_trainings to authenticated;
grant select on table public.compliance_training_attendees to authenticated;
grant select, insert, update on table public.compliance_trainings to service_role;
grant select, insert, update on table public.compliance_training_attendees to service_role;

-- Los leen los mismos roles que atienden el panel de cumplimiento.
create policy compliance_trainings_select
  on public.compliance_trainings for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );
create policy compliance_training_attendees_select
  on public.compliance_training_attendees for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );
