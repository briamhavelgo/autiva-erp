-- Aditivo: clasificación jerárquica tipo Citrus sobre el catálogo existente.
-- No se copian cuentas reales ni se crea un catálogo por defecto.

alter table public.accounting_accounts
  add column level integer,
  add column category text,
  add column group_key text;

-- Backfill seguro para las cuentas ya creadas.
update public.accounting_accounts
set group_key = type::text;

with recursive hierarchy as (
  select a.id, a.dealer_id, 1 as depth
  from public.accounting_accounts a
  where a.parent_id is null
  union all
  select child.id, child.dealer_id, parent.depth + 1
  from public.accounting_accounts child
  join hierarchy parent
    on parent.id = child.parent_id and parent.dealer_id = child.dealer_id
  where parent.depth < 100
)
update public.accounting_accounts a
set level = hierarchy.depth
from hierarchy
where hierarchy.id = a.id;

update public.accounting_accounts set level = 1 where level is null;

update public.accounting_accounts a
set category = case
  when exists (
    select 1 from public.accounting_accounts child
    where child.parent_id = a.id and child.dealer_id = a.dealer_id
  ) then 'control'
  else 'auxiliar'
end;

alter table public.accounting_accounts
  alter column level set not null,
  alter column category set not null,
  alter column group_key set not null,
  add constraint accounting_accounts_level_check check (level >= 1),
  add constraint accounting_accounts_category_check check (category in ('control', 'auxiliar')),
  add constraint accounting_accounts_group_key_check
    check (group_key in ('asset', 'liability', 'equity', 'income', 'expense', 'order')),
  add constraint accounting_accounts_group_type_check
    check (group_key = 'order' or group_key = type::text);

-- Las altas manuales existentes siguen funcionando: completan la clasificación
-- desde type/parent_id/is_postable cuando no la envían.
create or replace function public.fill_accounting_account_classification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_parent_level integer;
begin
  if new.group_key is null then
    new.group_key := new.type::text;
  end if;
  if new.level is null then
    if new.parent_id is null then
      new.level := 1;
    else
      select parent.level into v_parent_level
      from public.accounting_accounts parent
      where parent.id = new.parent_id and parent.dealer_id = new.dealer_id;
      new.level := coalesce(v_parent_level + 1, 1);
    end if;
  end if;
  if new.category is null then
    new.category := case when new.is_postable then 'auxiliar' else 'control' end;
  end if;
  return new;
end;
$function$;

create trigger accounting_accounts_classification
before insert on public.accounting_accounts
for each row execute function public.fill_accounting_account_classification();

-- Importación atómica de un catálogo completo. Solo service_role: la acción ERP
-- valida el permiso de finanzas y deriva el dealer de la sesión.
create or replace function public.import_accounting_accounts(
  p_dealer_id uuid,
  p_rows jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_row jsonb;
  v_identifier text;
  v_name text;
  v_group text;
  v_level integer;
  v_category text;
  v_postable boolean;
  v_parent_identifier text;
  v_type public.accounting_account_type;
  v_parent_id uuid;
  v_count integer := 0;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede importar catálogos contables.' using errcode = '42501';
  end if;
  if p_dealer_id is null or not exists (
    select 1 from public.dealers where id = p_dealer_id
  ) then
    raise exception 'Concesionario no encontrado.' using errcode = '22023';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'El catálogo debe ser un arreglo de cuentas.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) = 0 then
    raise exception 'El catálogo no contiene filas.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'El catálogo supera el máximo de 5000 cuentas.' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) is distinct from 'object' then
      raise exception 'Cada fila del catálogo debe ser un objeto.' using errcode = '22023';
    end if;

    if jsonb_typeof(v_row->'identifier') is distinct from 'string' then
      raise exception 'Identificador de cuenta requerido.' using errcode = '22023';
    end if;
    v_identifier := btrim(v_row->>'identifier');
    if v_identifier = '' or char_length(v_identifier) > 64 then
      raise exception 'Identificador de cuenta inválido.' using errcode = '22023';
    end if;

    if jsonb_typeof(v_row->'name') is distinct from 'string' then
      raise exception 'Nombre de cuenta requerido para %.', v_identifier using errcode = '22023';
    end if;
    v_name := btrim(v_row->>'name');
    if v_name = '' or char_length(v_name) > 200 then
      raise exception 'Nombre de cuenta inválido para %.', v_identifier using errcode = '22023';
    end if;

    v_group := btrim(coalesce(v_row->>'group_key', ''));
    if v_group not in ('asset', 'liability', 'equity', 'income', 'expense', 'order') then
      raise exception 'Grupo inválido para %: %.', v_identifier, v_group using errcode = '22023';
    end if;

    if jsonb_typeof(v_row->'level') is distinct from 'number'
      or (v_row->>'level') !~ '^[0-9]+$'
    then
      raise exception 'Nivel inválido para %.', v_identifier using errcode = '22023';
    end if;
    v_level := (v_row->>'level')::integer;
    if v_level < 1 or v_level > 20 then
      raise exception 'Nivel inválido para %.', v_identifier using errcode = '22023';
    end if;

    v_category := btrim(coalesce(v_row->>'category', ''));
    if v_category not in ('control', 'auxiliar') then
      raise exception 'Categoría inválida para %: %.', v_identifier, v_category using errcode = '22023';
    end if;

    if jsonb_typeof(v_row->'is_postable') is distinct from 'boolean' then
      raise exception 'Tipo General/Detalle inválido para %.', v_identifier using errcode = '22023';
    end if;
    v_postable := (v_row->>'is_postable')::boolean;

    if v_row ? 'parent_identifier' and jsonb_typeof(v_row->'parent_identifier') not in ('null', 'string') then
      raise exception 'Cuenta padre inválida para %.', v_identifier using errcode = '22023';
    end if;
    v_parent_identifier := nullif(btrim(v_row->>'parent_identifier'), '');

    if v_parent_identifier = v_identifier then
      raise exception 'Una cuenta no puede ser su propio padre (%).', v_identifier using errcode = '23514';
    end if;
    if v_parent_identifier is null and v_level <> 1 then
      raise exception 'La cuenta % tiene nivel % pero no declara cuenta padre.', v_identifier, v_level using errcode = '23514';
    end if;
    if v_parent_identifier is not null and v_level <= 1 then
      raise exception 'La cuenta % no puede tener nivel % y cuenta padre.', v_identifier, v_level using errcode = '23514';
    end if;
  end loop;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    group by lower(btrim(r->>'identifier'))
    having count(*) > 1
  ) then
    raise exception 'El catálogo contiene identificadores duplicados.' using errcode = '23505';
  end if;

  if exists (
    select 1
    from public.accounting_accounts account
    join jsonb_array_elements(p_rows) r
      on lower(account.code) = lower(btrim(r->>'identifier'))
    where account.dealer_id = p_dealer_id
  ) then
    raise exception 'El catálogo contiene cuentas que ya existen en el concesionario.' using errcode = '23505';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    where nullif(btrim(r->>'parent_identifier'), '') is not null
      and not exists (
        select 1 from public.accounting_accounts parent
        where parent.dealer_id = p_dealer_id
          and lower(parent.code) = lower(btrim(r->>'parent_identifier'))
      )
      and not exists (
        select 1 from jsonb_array_elements(p_rows) fp
        where lower(btrim(fp->>'identifier')) = lower(btrim(r->>'parent_identifier'))
      )
  ) then
    raise exception 'El catálogo referencia una cuenta padre inexistente en el concesionario.' using errcode = '23503';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    left join public.accounting_accounts existing_parent
      on existing_parent.dealer_id = p_dealer_id
     and lower(existing_parent.code) = lower(btrim(r->>'parent_identifier'))
    left join jsonb_array_elements(p_rows) fp
      on lower(btrim(fp->>'identifier')) = lower(btrim(r->>'parent_identifier'))
    where nullif(btrim(r->>'parent_identifier'), '') is not null
      and (r->>'level')::integer
        <> coalesce(existing_parent.level, (fp->>'level')::integer) + 1
  ) then
    raise exception 'El nivel de una cuenta no coincide con el de su cuenta padre.' using errcode = '23514';
  end if;

  for v_row in
    select value
    from jsonb_array_elements(p_rows)
    order by (value->>'level')::integer, lower(btrim(value->>'identifier'))
  loop
    v_identifier := btrim(v_row->>'identifier');
    v_name := btrim(v_row->>'name');
    v_group := btrim(v_row->>'group_key');
    v_level := (v_row->>'level')::integer;
    v_category := btrim(v_row->>'category');
    v_postable := (v_row->>'is_postable')::boolean;
    v_parent_identifier := nullif(btrim(v_row->>'parent_identifier'), '');
    v_type := case
      when v_group = 'order' then 'asset'::public.accounting_account_type
      else v_group::public.accounting_account_type
    end;

    if v_parent_identifier is null then
      v_parent_id := null;
    else
      select parent.id into v_parent_id
      from public.accounting_accounts parent
      where parent.dealer_id = p_dealer_id
        and lower(parent.code) = lower(v_parent_identifier);
      if v_parent_id is null then
        raise exception 'Cuenta padre no encontrada: %.', v_parent_identifier using errcode = '23503';
      end if;
    end if;

    insert into public.accounting_accounts (
      dealer_id, code, name, type, parent_id, is_postable, level, category, group_key, created_by
    ) values (
      p_dealer_id, v_identifier, v_name, v_type, v_parent_id, v_postable,
      v_level, v_category, v_group, auth.uid()
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

revoke all on function public.fill_accounting_account_classification() from public, anon, authenticated;
revoke all on function public.import_accounting_accounts(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_accounting_accounts(uuid, jsonb) to service_role;
