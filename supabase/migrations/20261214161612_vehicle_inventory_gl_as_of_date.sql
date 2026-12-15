-- Supabase RPC no soporta funciones sobrecargadas; conserva el contrato legacy.
create function public.get_vehicle_inventory_gl_reconciliation_as_of_date(
  p_dealer_id uuid,
  p_cut_date date
)
returns table (
  journal_line_id uuid,
  entry_id uuid,
  entry_date date,
  description text,
  source_type text,
  source_id uuid,
  reversal_of uuid,
  account_id uuid,
  account_code text,
  account_name text,
  vehicle_id uuid,
  stock_no text,
  vin text,
  make text,
  model text,
  base_debit text,
  base_credit text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer uuid;
begin
  if auth.role() = 'service_role' then
    v_dealer := p_dealer_id;
  else
    if not public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer']) then
      raise exception 'No autorizado.' using errcode = '42501';
    end if;

    v_dealer := public.current_dealer_id();
    if p_dealer_id is distinct from v_dealer then
      raise exception 'Concesionario inválido.' using errcode = '42501';
    end if;
  end if;

  if v_dealer is null or not exists (
    select 1 from public.dealers d where d.id = v_dealer
  ) then
    raise exception 'Concesionario no encontrado.' using errcode = '22023';
  end if;

  if p_cut_date is null then
    raise exception 'La fecha de corte es obligatoria.' using errcode = '22023';
  end if;

  return query
  select
    l.id as journal_line_id,
    e.id as entry_id,
    e.entry_date,
    e.description,
    e.source_type,
    e.source_id,
    e.reversal_of,
    a.id as account_id,
    a.code as account_code,
    a.name as account_name,
    e.vehicle_id,
    v.stock_no,
    v.vin,
    v.make,
    v.model,
    l.base_debit::text,
    l.base_credit::text
  from public.journal_entries e
  join public.journal_lines l
    on l.dealer_id = e.dealer_id
    and l.entry_id = e.id
  join public.accounting_accounts a
    on a.dealer_id = l.dealer_id
    and a.id = l.account_id
  join (
    select distinct r.dealer_id, r.account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_dealer
      and r.role = 'inventory'
  ) inventory_accounts
    on inventory_accounts.dealer_id = l.dealer_id
    and inventory_accounts.account_id = l.account_id
  left join public.vehicles v
    on v.dealer_id = e.dealer_id
    and v.id = e.vehicle_id
  where e.dealer_id = v_dealer
    and e.entry_date <= p_cut_date
    and e.status in ('posted', 'reversed')
  order by e.entry_date, e.id, l.id;
end;
$function$;

revoke all on function public.get_vehicle_inventory_gl_reconciliation_as_of_date(uuid, date)
  from public, anon;
grant execute on function public.get_vehicle_inventory_gl_reconciliation_as_of_date(uuid, date)
  to authenticated, service_role;
