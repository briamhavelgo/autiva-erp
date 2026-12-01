-- Serie fiscal con rango autorizado, vencimiento y número de autorización.
--
-- Antes: `ncf_sequences` solo tenía el contador (`current`). No había rango, vencimiento ni
-- autorización, y nadie podía cambiarla desde la aplicación: un dealer que ya venía usando
-- comprobantes no podía decir «empezar en el 153» sin intervenir la base. La emisión nunca se
-- detenía por rango agotado ni por serie vencida.
--
-- Ahora:
--   1. La secuencia guarda `range_start`, `range_end`, `expires_at` y `authorization_number`
--      (los mismos nombres de `ecf_sequences`). Todos son opcionales: una serie sin rango se
--      comporta como hasta ahora.
--   2. `next_ncf`, por donde pasa toda emisión, se detiene con un mensaje claro si la serie
--      venció o si el rango se agotó. La reserva del número sigue siendo atómica dentro del
--      RPC de emisión; no se separa de la factura.
--   3. `update_ncf_sequence` es el único camino para cambiarla: propietario y administración,
--      con validaciones y auditoría. La tabla sigue sin escritura directa.
--
-- No toca las secuencias e-CF (`ecf_sequences`) ni el corte obligatorio a e-CF.

-- ---------------------------------------------------------------------------
-- 1. Columnas
-- ---------------------------------------------------------------------------
alter table public.ncf_sequences
  add column if not exists range_start integer,
  add column if not exists range_end integer,
  add column if not exists expires_at date,
  add column if not exists authorization_number text,
  add column if not exists updated_at timestamptz,
  add column if not exists updated_by uuid references public.profiles (id) on delete set null;

alter table public.ncf_sequences
  add constraint ncf_sequences_range_check check (
    (range_start is null and range_end is null)
    or (range_start is not null and range_end is not null
        and range_start >= 1 and range_end >= range_start and range_end <= 99999999)
  ),
  add constraint ncf_sequences_authorization_check check (
    authorization_number is null or char_length(btrim(authorization_number)) between 1 and 60
  );

-- ---------------------------------------------------------------------------
-- 2. next_ncf: se detiene con la serie vencida o el rango agotado
--    Misma firma, permisos y reserva atómica de siempre; solo agrega los dos controles.
-- ---------------------------------------------------------------------------
create or replace function public.next_ncf(p_dealer uuid, p_type public.ncf_type, p_branch uuid default null)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.ncf_sequences;
  code text;
  v_today date := (now() at time zone 'America/Santo_Domingo')::date;
  v_next integer;
begin
  if auth.role() <> 'service_role'
     and not public.is_superadmin()
     and p_dealer <> public.current_dealer_id() then
    raise exception 'forbidden';
  end if;

  select * into r from public.ncf_sequences
  where dealer_id = p_dealer and ncf_type = p_type and coalesce(branch_id, '00000000-0000-0000-0000-000000000000') = coalesce(p_branch, '00000000-0000-0000-0000-000000000000')
    and enabled
  for update;
  if r is null then raise exception 'no hay secuencia NCF habilitada para %', p_type; end if;

  if r.expires_at is not null and r.expires_at < v_today then
    raise exception 'La serie fiscal % venció el %. Actualiza el vencimiento en Impuestos → Serie fiscal antes de emitir.',
      p_type, to_char(r.expires_at, 'DD/MM/YYYY') using errcode = '55000';
  end if;

  -- Con rango autorizado, el primer número emitido nunca es menor que el inicio del rango.
  v_next := greatest(r.current + 1, coalesce(r.range_start, 1));
  if r.range_end is not null and v_next > r.range_end then
    raise exception 'El rango autorizado de la serie % se agotó (llegó al número %). Actualiza el rango en Impuestos → Serie fiscal antes de emitir.',
      p_type, lpad(r.range_end::text, 8, '0') using errcode = '55000';
  end if;

  update public.ncf_sequences set current = v_next where id = r.id;
  code := coalesce(nullif(r.prefix, ''), p_type::text);
  return code || lpad(v_next::text, 8, '0');
end;
$$;

revoke execute on function public.next_ncf(uuid, public.ncf_type, uuid) from public, anon, authenticated;
grant execute on function public.next_ncf(uuid, public.ncf_type, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. update_ncf_sequence: único camino para cambiar la serie
-- ---------------------------------------------------------------------------
create or replace function public.update_ncf_sequence(
  p_dealer_id uuid,
  p_sequence_id uuid,
  p_range_start integer,
  p_range_end integer,
  p_expires_at date,
  p_authorization_number text,
  p_next_number integer,
  p_enabled boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.ncf_sequences;
  v_today date := (now() at time zone 'America/Santo_Domingo')::date;
  v_code text;
  v_last_issued integer;
  v_current integer;
  v_authorization text := nullif(btrim(coalesce(p_authorization_number, '')), '');
  v_before jsonb;
  v_after jsonb;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not (
    public.is_superadmin()
    or (p_dealer_id = public.current_dealer_id() and public.has_role(array['owner', 'admin']))
  ) then
    raise exception 'Solo el propietario o administración pueden cambiar la serie fiscal' using errcode = '42501';
  end if;

  select * into r from public.ncf_sequences
  where id = p_sequence_id and dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'La serie fiscal no existe para este concesionario' using errcode = 'P0002';
  end if;

  -- Rango: completo o vacío.
  if (p_range_start is null) <> (p_range_end is null) then
    raise exception 'Indica el rango completo (desde y hasta) o déjalo vacío' using errcode = '22023';
  end if;
  if p_range_start is not null then
    if p_range_start < 1 or p_range_end < p_range_start or p_range_end > 99999999 then
      raise exception 'El rango no es válido: debe ir de 1 a 99999999 y el final no puede ser menor que el inicio' using errcode = '22023';
    end if;
  end if;

  if v_authorization is not null and char_length(v_authorization) > 60 then
    raise exception 'El número de autorización no puede superar 60 caracteres' using errcode = '22023';
  end if;

  -- Vencimiento: no se puede fijar una fecha pasada (sí conservar la que ya tenía).
  if p_expires_at is not null and p_expires_at < v_today and p_expires_at is distinct from r.expires_at then
    raise exception 'El vencimiento no puede ser una fecha pasada' using errcode = '22023';
  end if;

  -- Último número ya emitido: el contador de la serie y, si no es de una sucursal, las facturas emitidas.
  v_code := coalesce(nullif(r.prefix, ''), r.ncf_type::text);
  v_last_issued := r.current;
  if r.branch_id is null then
    select greatest(v_last_issued, coalesce(max(case when right(i.ncf, 8) ~ '^[0-9]{8}$' then right(i.ncf, 8)::integer end), 0))
    into v_last_issued
    from public.invoices i
    where i.dealer_id = p_dealer_id
      and left(i.ncf, length(v_code)) = v_code
      and length(i.ncf) = length(v_code) + 8;
  end if;

  v_current := r.current;
  if p_next_number is not null then
    if p_next_number <= v_last_issued then
      raise exception 'El siguiente número debe ser mayor que el último emitido (%)', lpad(v_last_issued::text, 8, '0') using errcode = '22023';
    end if;
    v_current := p_next_number - 1;
  end if;

  if p_range_start is not null then
    if p_next_number is not null and (p_next_number < p_range_start or p_next_number > p_range_end) then
      raise exception 'El siguiente número debe estar dentro del rango autorizado (% a %)', lpad(p_range_start::text, 8, '0'), lpad(p_range_end::text, 8, '0') using errcode = '22023';
    end if;
    if p_range_end < v_current then
      raise exception 'El rango termina en el %, pero ya se emitió hasta el %', lpad(p_range_end::text, 8, '0'), lpad(v_current::text, 8, '0') using errcode = '22023';
    end if;
  end if;

  v_before := jsonb_build_object(
    'range_start', r.range_start, 'range_end', r.range_end, 'expires_at', r.expires_at,
    'authorization_number', r.authorization_number, 'current', r.current, 'enabled', r.enabled
  );

  update public.ncf_sequences
  set range_start = p_range_start,
      range_end = p_range_end,
      expires_at = p_expires_at,
      authorization_number = v_authorization,
      current = v_current,
      enabled = coalesce(p_enabled, r.enabled),
      updated_at = now(),
      updated_by = auth.uid()
  where id = r.id
  returning jsonb_build_object(
    'range_start', range_start, 'range_end', range_end, 'expires_at', expires_at,
    'authorization_number', authorization_number, 'current', current, 'enabled', enabled
  ) into v_after;

  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (
    p_dealer_id, auth.uid(), 'update', 'ncf_sequence', r.id::text,
    jsonb_build_object('ncf_type', r.ncf_type, 'before', v_before, 'after', v_after)
  );

  return jsonb_build_object('before', v_before, 'after', v_after);
end;
$$;

revoke all on function public.update_ncf_sequence(uuid, uuid, integer, integer, date, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.update_ncf_sequence(uuid, uuid, integer, integer, date, text, integer, boolean) to authenticated;
grant execute on function public.update_ncf_sequence(uuid, uuid, integer, integer, date, text, integer, boolean) to service_role;

comment on function public.update_ncf_sequence(uuid, uuid, integer, integer, date, text, integer, boolean) is
  'Propietario o administración: rango, vencimiento, autorización, siguiente número y habilitada de una serie NCF. Nunca retrocede el contador.';
