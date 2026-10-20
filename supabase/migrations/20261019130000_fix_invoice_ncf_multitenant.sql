-- =====================================================================
-- P0 multi-tenant and fiscal sequence hardening.
--
-- 1. NCF/e-NCF are unique per dealer, never globally: DGII authorizes
--    ranges per RSNC/dealer, so two dealers can legitimately issue the
--    same B01/E31 number.
-- 2. Fiscal sequences are only reserved inside service-role RPCs.
-- 3. e-CF policy changes go through a checked RPC instead of direct
--    table writes.
-- =====================================================================

-- 1. Replace the global unique NCF constraint with a per-dealer key.
alter table public.invoices
  drop constraint if exists invoices_ncf_key;

create unique index if not exists invoices_dealer_ncf_unique_idx
  on public.invoices (dealer_id, ncf);

comment on index public.invoices_dealer_ncf_unique_idx is
  'NCF/e-NCF uniqueness is per dealer: the same number can exist under different RSNC.';

-- 2. Sequence reservation is internal to emission RPCs only.
revoke execute on function public.next_ncf(uuid, public.ncf_type, uuid) from public, anon, authenticated;
grant execute on function public.next_ncf(uuid, public.ncf_type, uuid) to service_role;

revoke execute on function public.next_encf(uuid, text) from public, anon, authenticated;
grant execute on function public.next_encf(uuid, text) to service_role;

-- 3. Fiscal sequence tables are read-only for tenant users; mutations
--    happen through emission RPCs or the checked e-CF policy RPC.
revoke insert, update, delete on public.ncf_sequences from authenticated;
revoke insert, update, delete on public.ecf_sequences from authenticated;
grant select on public.ncf_sequences to authenticated;
grant select on public.ecf_sequences to authenticated;

-- Owner/admin-only replacement for the direct e-CF sequence upsert.
create or replace function public.save_ecf_policy(
  p_dealer_id uuid,
  p_sequences jsonb,
  p_disable text[] default '{}'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_item jsonb;
  v_type text;
  v_start bigint;
  v_end bigint;
  v_expires date;
  v_enabled boolean;
  v_updated integer := 0;
  v_disabled integer := 0;
begin
  if auth.uid() is null then
    raise exception 'auth required' using errcode = '42501';
  end if;
  if not (
    public.is_superadmin()
    or (
      p_dealer_id = public.current_dealer_id()
      and public.has_role(array['owner', 'admin'])
    )
  ) then
    raise exception 'sin permisos para configurar la política e-CF' using errcode = '42501';
  end if;
  if p_sequences is null or jsonb_typeof(p_sequences) <> 'array' then
    raise exception 'p_sequences debe ser un arreglo JSON' using errcode = '22023';
  end if;

  for v_item in select * from jsonb_array_elements(p_sequences)
  loop
    v_type := v_item->>'ecf_type';
    if v_type is null or v_type not in ('E31', 'E32', 'E33', 'E34') then
      raise exception 'tipo e-CF inválido: %', coalesce(v_type, '(null)') using errcode = '22023';
    end if;
    v_start := (v_item->>'range_start')::bigint;
    v_end := (v_item->>'range_end')::bigint;
    v_expires := nullif(v_item->>'expires_at', '')::date;
    v_enabled := coalesce((v_item->>'enabled')::boolean, false);

    insert into public.ecf_sequences (dealer_id, ecf_type, range_start, range_end, expires_at, enabled)
    values (p_dealer_id, v_type, v_start, v_end, v_expires, v_enabled)
    on conflict (dealer_id, ecf_type) do update
      set range_start = excluded.range_start,
          range_end = excluded.range_end,
          expires_at = excluded.expires_at,
          enabled = excluded.enabled,
          updated_at = now();

    v_updated := v_updated + 1;
  end loop;

  if p_disable is not null then
    foreach v_type in array p_disable
    loop
      if v_type not in ('E31', 'E32', 'E33', 'E34') then
        raise exception 'tipo e-CF inválido para deshabilitar: %', v_type using errcode = '22023';
      end if;
      update public.ecf_sequences
      set enabled = false,
          updated_at = now()
      where dealer_id = p_dealer_id
        and ecf_type = v_type;
      v_disabled := v_disabled + 1;
    end loop;
  end if;

  return jsonb_build_object('updated', v_updated, 'disabled', v_disabled);
end;
$$;

revoke all on function public.save_ecf_policy(uuid, jsonb, text[]) from public, anon, authenticated;
grant execute on function public.save_ecf_policy(uuid, jsonb, text[]) to authenticated;
grant execute on function public.save_ecf_policy(uuid, jsonb, text[]) to service_role;

comment on function public.save_ecf_policy(uuid, jsonb, text[]) is
  'Owner/admin e-CF range policy update; never rewinds the reserved counter.';
