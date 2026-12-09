-- Card #41: Catálogo parte 2 — flujo de efectivo por cuenta, corriente/no corriente, grupos Costo y De orden, y clonar cuenta.

alter table public.accounting_accounts
  add column if not exists is_current boolean,
  add column if not exists cash_flow_category text not null default 'none';

-- Backfill is_current para cuentas existentes (solo activo y pasivo llevan marca corriente/no corriente).
update public.accounting_accounts
set is_current = case
  when group_key in ('asset', 'liability') then
    case
      when code like '12%' or code like '15%' or code like '22%' or code like '25%' then false
      else true
    end
  else null
end;

-- Backfill cash_flow_category = 'cash' para cuentas ligadas a bancos, cajas o reglas cash/bank.
update public.accounting_accounts a
set cash_flow_category = 'cash'
where a.group_key = 'asset'
  and (
    exists (
      select 1 from public.bank_accounts b
      where b.dealer_id = a.dealer_id and b.accounting_account_id = a.id
    )
    or exists (
      select 1 from public.cash_boxes c
      where c.dealer_id = a.dealer_id and c.accounting_account_id = a.id
    )
    or exists (
      select 1 from public.accounting_posting_rules r
      where r.dealer_id = a.dealer_id and r.account_id = a.id and r.role in ('cash', 'bank')
    )
  );

alter table public.accounting_accounts
  drop constraint if exists accounting_accounts_group_key_check,
  drop constraint if exists accounting_accounts_group_type_check,
  drop constraint if exists accounting_accounts_cash_flow_category_check,
  drop constraint if exists accounting_accounts_is_current_check;

alter table public.accounting_accounts
  add constraint accounting_accounts_group_key_check
    check (group_key in ('asset', 'liability', 'equity', 'income', 'expense', 'cost', 'order')),
  add constraint accounting_accounts_group_type_check
    check (
      (group_key = 'order' and type = 'asset')
      or (group_key = 'cost' and type = 'expense')
      or (group_key = type::text)
    ),
  add constraint accounting_accounts_cash_flow_category_check
    check (cash_flow_category in ('cash', 'operating', 'investing', 'financing', 'none')),
  add constraint accounting_accounts_is_current_check
    check (
      (group_key in ('asset', 'liability') and is_current is not null)
      or (group_key not in ('asset', 'liability') and is_current is null)
    );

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

  if tg_op = 'INSERT' then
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
  else
    if new.parent_id is distinct from old.parent_id then
      if new.parent_id is null then
        new.level := 1;
      else
        select parent.level into v_parent_level
        from public.accounting_accounts parent
        where parent.id = new.parent_id and parent.dealer_id = new.dealer_id;
        new.level := coalesce(v_parent_level + 1, 1);
      end if;
    end if;
    if new.is_postable is distinct from old.is_postable then
      new.category := case when new.is_postable then 'auxiliar' else 'control' end;
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.group_key in ('asset', 'liability') and new.is_current is null then
      new.is_current := true;
    end if;
  elsif new.group_key is distinct from old.group_key then
    if new.group_key in ('asset', 'liability') then
      new.is_current := coalesce(new.is_current, true);
    else
      new.is_current := null;
    end if;
  end if;

  new.cash_flow_category := coalesce(nullif(btrim(new.cash_flow_category), ''), 'none');
  return new;
end;
$function$;

drop trigger if exists accounting_accounts_classification on public.accounting_accounts;
create trigger accounting_accounts_classification
before insert or update of parent_id, is_postable, group_key, type
on public.accounting_accounts
for each row execute function public.fill_accounting_account_classification();

create or replace function public.guard_accounting_account_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (new.code is distinct from old.code or new.type is distinct from old.type)
    and exists (
      select 1
      from public.journal_lines line
      where line.dealer_id = old.dealer_id
        and line.account_id = old.id
    )
  then
    raise exception 'No se puede cambiar el código o tipo de una cuenta con movimientos.'
      using errcode = '23514';
  end if;

  if new.group_key is distinct from old.group_key
    and exists (
      select 1
      from public.journal_lines line
      where line.dealer_id = old.dealer_id
        and line.account_id = old.id
    )
  then
    raise exception 'No se puede cambiar el grupo de una cuenta con movimientos.'
      using errcode = '23514';
  end if;

  if old.is_active and not new.is_active then
    if exists (
      select 1
      from public.accounting_posting_rules rule
      where rule.dealer_id = old.dealer_id
        and rule.account_id = old.id
    ) then
      raise exception 'No se puede desactivar una cuenta usada por una regla de contabilización activa.'
        using errcode = '23514';
    end if;

    if exists (
      select 1
      from public.bank_accounts bank
      where bank.dealer_id = old.dealer_id
        and bank.accounting_account_id = old.id
    ) or exists (
      select 1
      from public.cash_boxes box
      where box.dealer_id = old.dealer_id
        and (box.accounting_account_id = old.id or box.adjustment_account_id = old.id)
    ) then
      raise exception 'No se puede desactivar una cuenta contable ligada a un banco o a una caja.'
        using errcode = '23514';
    end if;

    if exists (
      select 1
      from public.transaction_concepts concept
      where concept.dealer_id = old.dealer_id
        and concept.is_active
        and concept.account_id = old.id
    ) or exists (
      select 1
      from public.transaction_concept_proposals proposal
      where proposal.dealer_id = old.dealer_id
        and proposal.status = 'pending'
        and proposal.proposed_account_id = old.id
    ) then
      raise exception 'No se puede desactivar una cuenta contable usada por un concepto activo o una propuesta pendiente.'
        using errcode = '23514';
    end if;

    if coalesce((
      select sum(line.base_debit - line.base_credit)
      from public.journal_lines line
      join public.journal_entries entry
        on entry.dealer_id = line.dealer_id
       and entry.id = line.entry_id
      where line.dealer_id = old.dealer_id
        and line.account_id = old.id
        and entry.status <> 'draft'
    ), 0) <> 0 then
      raise exception 'No se puede desactivar una cuenta con saldo distinto de cero.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

drop trigger if exists accounting_accounts_update_guards on public.accounting_accounts;
create trigger accounting_accounts_update_guards
before update of code, type, group_key, is_active
on public.accounting_accounts
for each row execute function public.guard_accounting_account_updates();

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
  v_parent_lock record;
  v_identifier text;
  v_name text;
  v_group text;
  v_level integer;
  v_category text;
  v_postable boolean;
  v_parent_identifier text;
  v_is_current boolean;
  v_cash_flow text;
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
    if v_group not in ('asset', 'liability', 'equity', 'income', 'expense', 'cost', 'order') then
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

    if v_row ? 'is_current' and jsonb_typeof(v_row->'is_current') not in ('null', 'boolean') then
      raise exception 'Valor corriente inválido para %.', v_identifier using errcode = '22023';
    end if;

    v_cash_flow := coalesce(nullif(btrim(v_row->>'cash_flow_category'), ''), 'none');
    if v_cash_flow not in ('cash', 'operating', 'investing', 'financing', 'none') then
      raise exception 'Clasificación de flujo de efectivo inválida para %: %.', v_identifier, v_cash_flow using errcode = '22023';
    end if;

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

  -- Keep existing parents stable until the group check and inserts complete.
  for v_parent_lock in
    select parent.id
    from public.accounting_accounts parent
    where parent.dealer_id = p_dealer_id
      and exists (
        select 1
        from jsonb_array_elements(p_rows) r
        where nullif(btrim(r->>'parent_identifier'), '') is not null
          and lower(parent.code) = lower(btrim(r->>'parent_identifier'))
      )
    order by parent.id
    for share of parent
  loop
    null;
  end loop;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) child
    join public.accounting_accounts parent
      on parent.dealer_id = p_dealer_id
     and lower(parent.code) = lower(btrim(child->>'parent_identifier'))
    where nullif(btrim(child->>'parent_identifier'), '') is not null
      and btrim(child->>'group_key') is distinct from parent.group_key
  ) then
    raise exception 'La cuenta hija y su cuenta padre deben pertenecer al mismo grupo contable.' using errcode = '23514';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) child
    join jsonb_array_elements(p_rows) parent
      on lower(btrim(parent->>'identifier')) = lower(btrim(child->>'parent_identifier'))
    where nullif(btrim(child->>'parent_identifier'), '') is not null
      and btrim(child->>'group_key') is distinct from btrim(parent->>'group_key')
  ) then
    raise exception 'La cuenta hija y su cuenta padre deben pertenecer al mismo grupo contable.' using errcode = '23514';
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
    v_cash_flow := coalesce(nullif(btrim(v_row->>'cash_flow_category'), ''), 'none');
    v_type := case
      when v_group = 'order' then 'asset'::public.accounting_account_type
      when v_group = 'cost' then 'expense'::public.accounting_account_type
      else v_group::public.accounting_account_type
    end;
    if v_group in ('asset', 'liability') then
      v_is_current := case
        when v_row ? 'is_current' and jsonb_typeof(v_row->'is_current') = 'boolean'
          then (v_row->>'is_current')::boolean
        else true
      end;
    else
      v_is_current := null;
    end if;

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
      dealer_id, code, name, type, parent_id, is_postable, level, category, group_key,
      is_current, cash_flow_category, created_by
    ) values (
      p_dealer_id, v_identifier, v_name, v_type, v_parent_id, v_postable,
      v_level, v_category, v_group, v_is_current, v_cash_flow, auth.uid()
    );
    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$function$;

revoke all on function public.import_accounting_accounts(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.import_accounting_accounts(uuid, jsonb) to service_role;

-- Clonar una cuenta existente conservando su grupo, padre, naturaleza imputable y clasificaciones.
create or replace function public.clone_accounting_account(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_source_account_id uuid,
  p_new_code text,
  p_new_name text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_source public.accounting_accounts%rowtype;
  v_code text := btrim(coalesce(p_new_code, ''));
  v_name text := btrim(coalesce(p_new_name, ''));
  v_new_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede clonar cuentas contables.' using errcode = '42501';
  end if;
  if p_dealer_id is null or p_source_account_id is null then
    raise exception 'Cuenta origen requerida.' using errcode = '22023';
  end if;
  if v_code = '' or char_length(v_code) > 64 then
    raise exception 'Código de cuenta inválido.' using errcode = '22023';
  end if;
  if v_name = '' or char_length(v_name) > 200 then
    raise exception 'Nombre de cuenta inválido.' using errcode = '22023';
  end if;

  select * into v_source
  from public.accounting_accounts
  where id = p_source_account_id
    and dealer_id = p_dealer_id;
  if not found then
    raise exception 'Cuenta origen no encontrada.' using errcode = 'P0002';
  end if;

  insert into public.accounting_accounts (
    dealer_id, code, name, type, parent_id, is_postable, is_active,
    level, category, group_key, is_current, cash_flow_category, created_by
  ) values (
    p_dealer_id,
    v_code,
    v_name,
    v_source.type,
    v_source.parent_id,
    v_source.is_postable,
    true,
    v_source.level,
    v_source.category,
    v_source.group_key,
    v_source.is_current,
    v_source.cash_flow_category,
    p_actor_id
  )
  returning id into v_new_id;

  insert into public.audit_logs (
    dealer_id, actor_id, action, entity, entity_id, meta
  ) values (
    p_dealer_id,
    p_actor_id,
    'create',
    'accounting_account',
    v_new_id::text,
    jsonb_build_object(
      'cloned_from', p_source_account_id,
      'code', v_code,
      'group_key', v_source.group_key
    )
  );

  return v_new_id;
end;
$function$;

revoke all on function public.clone_accounting_account(uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.clone_accounting_account(uuid, uuid, uuid, text, text) to service_role;
