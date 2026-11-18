-- Expediente por orden (#18): versiones de los documentos de venta y lectura para ventas.
--
-- * Cada documento de una orden con tipo (`sale_document_code`) lleva versión. Subir otro del mismo
--   tipo crea la versión siguiente y deja la anterior como histórica; nunca se borra ni se reemplaza.
-- * Las filas de una orden son evidencia: solo se puede editar el título. El archivo, el tipo, la
--   versión y la orden no cambian.
-- * El cliente y el vehículo del expediente salen de la orden (sale_orders), no se copian, para que
--   no queden desfasados si el borrador cambia de cliente o de unidad.
-- * Ventas puede leer los documentos ligados a una orden (la ruta de descarga ya se lo permitía,
--   pero la política de lectura se lo negaba). Los documentos de oficina siguen sin verlo.

alter table public.documents
  add column version integer not null default 1,
  add column supersedes_id uuid,
  add column is_current boolean not null default true;

-- Los documentos existentes del mismo tipo en una orden pasan a ser versiones ordenadas por fecha.
with ranked as (
  select
    id,
    row_number() over w as rn,
    lag(id) over w as previous_id,
    count(*) over (partition by dealer_id, sale_order_id, sale_document_code) as total
  from public.documents
  where sale_order_id is not null and sale_document_code is not null
  window w as (partition by dealer_id, sale_order_id, sale_document_code order by created_at, id)
)
update public.documents d
set version = ranked.rn,
    supersedes_id = ranked.previous_id,
    is_current = (ranked.rn = ranked.total)
from ranked
where d.id = ranked.id;

create unique index documents_dealer_id_id_key
  on public.documents (dealer_id, id);

alter table public.documents
  add constraint documents_same_dealer_supersedes_fkey
  foreign key (dealer_id, supersedes_id)
  references public.documents (dealer_id, id);

alter table public.documents
  add constraint documents_version_positive check (version >= 1),
  add constraint documents_supersedes_has_order check (supersedes_id is null or sale_order_id is not null);

-- Una sola versión vigente por orden y tipo.
create unique index documents_one_current_per_sale_type
  on public.documents (dealer_id, sale_order_id, sale_document_code)
  where is_current and sale_order_id is not null and sale_document_code is not null;

create or replace function public.sale_document_assign_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_previous record;
begin
  if new.sale_order_id is null or new.sale_document_code is null then
    -- Fuera de una orden o sin tipo no hay versionado.
    new.version := 1;
    new.supersedes_id := null;
    new.is_current := true;
    return new;
  end if;

  -- Serializa subidas simultáneas del mismo tipo para la misma orden.
  perform pg_advisory_xact_lock(
    hashtextextended(new.dealer_id::text || ':' || new.sale_order_id::text || ':' || new.sale_document_code, 0)
  );

  select d.id, d.version
  into v_previous
  from public.documents d
  where d.dealer_id = new.dealer_id
    and d.sale_order_id = new.sale_order_id
    and d.sale_document_code = new.sale_document_code
    and d.is_current;

  new.is_current := true;
  if found then
    new.version := v_previous.version + 1;
    new.supersedes_id := v_previous.id;
    update public.documents set is_current = false where id = v_previous.id;
  else
    new.version := 1;
    new.supersedes_id := null;
  end if;
  return new;
end;
$function$;

create trigger documents_assign_version
before insert on public.documents
for each row execute function public.sale_document_assign_version();

create or replace function public.guard_sale_document_evidence()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if old.sale_order_id is null then
    return new;
  end if;

  if new.dealer_id is distinct from old.dealer_id
    or new.sale_order_id is distinct from old.sale_order_id
    or new.sale_document_code is distinct from old.sale_document_code
    or new.file_path is distinct from old.file_path
    or new.mime is distinct from old.mime
    or new.size is distinct from old.size
    or new.uploaded_by is distinct from old.uploaded_by
    or new.created_at is distinct from old.created_at
    or new.version is distinct from old.version
    or new.supersedes_id is distinct from old.supersedes_id
  then
    raise exception 'Un documento de venta no se puede modificar; registra una nueva versión.' using errcode = '23514';
  end if;

  -- La vigencia solo la cambia el trigger de versiones al registrar la siguiente.
  if new.is_current is distinct from old.is_current and pg_trigger_depth() < 2 then
    raise exception 'La versión vigente cambia al registrar una nueva versión del documento.' using errcode = '23514';
  end if;

  return new;
end;
$function$;

create trigger documents_sale_evidence_no_update
before update on public.documents
for each row execute function public.guard_sale_document_evidence();

revoke all on function public.sale_document_assign_version() from public, anon, authenticated;
revoke all on function public.guard_sale_document_evidence() from public, anon, authenticated;

-- Lectura: roles de oficina ven todo; ventas solo lo que está ligado a una orden.
drop policy if exists tenant_select on public.documents;
create policy tenant_select on public.documents
  for select to authenticated
  using (
    (
      dealer_id = public.current_dealer_id()
      and (
        public.has_role(array['owner', 'admin', 'manager', 'viewer']::text[])
        or (sale_order_id is not null and public.has_role(array['sales']::text[]))
      )
    )
    or public.is_superadmin()
  );

comment on column public.documents.version is 'Versión del documento de venta dentro de su orden y tipo; 1 para el primero.';
comment on column public.documents.supersedes_id is 'Versión anterior que esta reemplaza; nula en la primera.';
comment on column public.documents.is_current is 'Verdadero solo en la versión vigente de cada tipo por orden.';
