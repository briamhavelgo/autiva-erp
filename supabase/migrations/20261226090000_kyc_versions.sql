-- Historial de versiones de la ficha «Conozca su Cliente».
-- Base normativa: Norma General DGII 02-2018, art. 33: los registros de la debida diligencia y los resultados de
-- los análisis se conservan 10 años. La ficha se sobrescribe al editarla, así que cada cambio deja una versión
-- completa con la fecha, quién lo hizo y el motivo (guardar la ficha, agregar o quitar un beneficiario final,
-- aprobar a una PEP, ajustar el riesgo o dar la ficha por revisada).
--
-- Cada versión guarda la ficha, los representantes y beneficiarios finales y la nacionalidad del cliente tal como
-- estaban en ese momento. Las versiones no se editan ni se borran. Solo se escriben desde el servidor, con la
-- función record_kyc_version, que arma la copia a partir de los datos guardados y no guarda dos veces lo mismo.

create table public.customer_kyc_versions (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete restrict,
  customer_id uuid not null,
  -- Número correlativo por cliente: 1 es la primera versión.
  version integer not null check (version >= 1),
  event text not null check (event in (
    'initial', 'profile_saved', 'person_added', 'person_removed', 'pep_approved', 'risk_override', 'reviewed'
  )),
  -- Quién hizo el cambio. Sin llave foránea: la versión se conserva aunque el usuario se elimine, y por eso el
  -- nombre se copia aquí.
  changed_by uuid,
  changed_by_name text,
  changed_at timestamptz not null default now(),
  -- { profile: {...}, nationality, persons: [...] }. Las personas incluyen a las retiradas (removed_at y su motivo).
  -- Los documentos de identidad quedan cifrados.
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
  constraint customer_kyc_versions_customer_fkey
    foreign key (dealer_id, customer_id) references public.customers (dealer_id, id) on delete restrict,
  constraint customer_kyc_versions_unique unique (dealer_id, customer_id, version)
);

create index customer_kyc_versions_customer_idx on public.customer_kyc_versions (dealer_id, customer_id, version desc);

alter table public.customer_kyc_versions enable row level security;
revoke all on table public.customer_kyc_versions from public, anon, authenticated, service_role;
grant select on table public.customer_kyc_versions to authenticated;
-- Ni siquiera el servidor inserta directo: las versiones nacen solo de record_kyc_version.
grant select on table public.customer_kyc_versions to service_role;

create policy customer_kyc_versions_select
  on public.customer_kyc_versions for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'sales', 'finance']))
  );

create or replace function public.customer_kyc_versions_immutable()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  raise exception 'Las versiones de la ficha Conozca su Cliente no se modifican ni se eliminan: se conservan 10 años (Norma 02-2018, art. 33).'
    using errcode = 'P0001';
end;
$$;

revoke all on function public.customer_kyc_versions_immutable() from public, anon, authenticated;

create trigger customer_kyc_versions_immutable
  before update or delete on public.customer_kyc_versions
  for each row execute function public.customer_kyc_versions_immutable();

-- Guarda una versión con el estado actual de la ficha del cliente. Devuelve el número de versión, o null si no hay
-- ficha o si no cambió nada desde la última versión.
create or replace function public.record_kyc_version(
  p_dealer_id uuid,
  p_customer_id uuid,
  p_event text,
  p_user_id uuid
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_profile public.customer_kyc_profiles%rowtype;
  v_snapshot jsonb;
  v_last_snapshot jsonb;
  v_last_version integer;
  v_name text;
begin
  select * into v_profile
  from public.customer_kyc_profiles
  where dealer_id = p_dealer_id and customer_id = p_customer_id;
  if not found then
    return null;
  end if;

  -- Dos cambios a la vez sobre el mismo cliente se numeran uno tras otro.
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':' || p_customer_id::text, 0));

  select jsonb_build_object(
    'profile', to_jsonb(v_profile) - array['id', 'dealer_id', 'customer_id', 'created_by', 'updated_by', 'created_at', 'updated_at'],
    'nationality', (select c.nationality from public.customers c where c.id = p_customer_id and c.dealer_id = p_dealer_id),
    'persons', coalesce((
      select jsonb_agg(
        to_jsonb(r) - array['dealer_id', 'customer_id', 'created_by', 'created_at', 'updated_at', 'retain_until']
        order by r.created_at, r.id
      )
      from public.customer_related_persons r
      where r.dealer_id = p_dealer_id and r.customer_id = p_customer_id
    ), '[]'::jsonb)
  ) into v_snapshot;

  select version, snapshot into v_last_version, v_last_snapshot
  from public.customer_kyc_versions
  where dealer_id = p_dealer_id and customer_id = p_customer_id
  order by version desc
  limit 1;

  if v_last_snapshot is not null and v_last_snapshot = v_snapshot then
    return null;
  end if;

  select nullif(btrim(full_name), '') into v_name from public.profiles where id = p_user_id;

  insert into public.customer_kyc_versions (dealer_id, customer_id, version, event, changed_by, changed_by_name, snapshot)
  values (p_dealer_id, p_customer_id, coalesce(v_last_version, 0) + 1, p_event, p_user_id, v_name, v_snapshot);

  return coalesce(v_last_version, 0) + 1;
end;
$$;

revoke all on function public.record_kyc_version(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.record_kyc_version(uuid, uuid, text, uuid) to service_role;

-- Las fichas que ya existen empiezan su historial con el estado actual.
select public.record_kyc_version(dealer_id, customer_id, 'initial', updated_by)
from public.customer_kyc_profiles;
