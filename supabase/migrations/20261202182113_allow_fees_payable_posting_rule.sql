create or replace function public.save_accounting_posting_rules(
  p_dealer_id uuid,
  p_rows jsonb
)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_dealer uuid;
  v_count integer;
  v_row jsonb;
  v_event text;
  v_role text;
  v_account_id uuid;
begin
  if auth.role() = 'service_role' then
    v_dealer := p_dealer_id;
  else
    if not public.has_role(array['owner', 'admin', 'manager', 'finance']) then
      raise exception 'No tienes permisos para guardar reglas de contabilización.' using errcode = '42501';
    end if;
    v_dealer := public.current_dealer_id();
    if p_dealer_id is distinct from v_dealer then
      raise exception 'Las reglas no pertenecen a tu concesionario.' using errcode = '42501';
    end if;
  end if;

  if v_dealer is null or not exists (
    select 1 from public.dealers where id = v_dealer
  ) then
    raise exception 'Concesionario no encontrado.' using errcode = '22023';
  end if;

  if p_rows is null or jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Las reglas deben ser un arreglo.' using errcode = '22023';
  end if;

  v_count := jsonb_array_length(p_rows);
  if v_count = 0 then
    raise exception 'El arreglo de reglas no contiene filas.' using errcode = '22023';
  end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_row) is distinct from 'object'
      or jsonb_typeof(v_row->'event_type') is distinct from 'string'
      or jsonb_typeof(v_row->'role') is distinct from 'string'
      or jsonb_typeof(v_row->'account_id') is distinct from 'string'
    then
      raise exception 'Cada regla requiere event_type, role y account_id.' using errcode = '22023';
    end if;

    v_event := btrim(v_row->>'event_type');
    if v_event not in (
      'sale_credit',
      'sale_cash',
      'cost_of_sale',
      'purchase_credit',
      'supplier_payment_withholding',
      'customer_collection',
      'consignment_sale',
      'commission_accrued',
      'commission_paid',
      'interest_income',
      'transfer',
      'credit_note'
    ) then
      raise exception 'Evento contable inválido: %.', v_event using errcode = '22023';
    end if;

    v_role := btrim(v_row->>'role');
    if v_role not in (
      'inventory',
      'accounts_payable',
      'cash',
      'bank',
      'accounts_receivable',
      'sales_revenue',
      'tax_payable',
      'tax_receivable',
      'cost_of_sales',
      'consignment_payable',
      'commission_income',
      'commission_expense',
      'commission_payable',
      'withholding_payable',
      'interest_income',
      'fees_payable'
    ) then
      raise exception 'Rol contable inválido: %.', v_role using errcode = '22023';
    end if;

    begin
      v_account_id := btrim(v_row->>'account_id')::uuid;
    exception when invalid_text_representation then
      raise exception 'Cuenta contable inválida: %.', v_row->>'account_id' using errcode = '22023';
    end;
  end loop;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    group by btrim(r->>'event_type'), btrim(r->>'role')
    having count(*) > 1
  ) then
    raise exception 'El arreglo contiene combinaciones evento/rol duplicadas.' using errcode = '23505';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    left join public.accounting_accounts a
      on a.id = btrim(r->>'account_id')::uuid
     and a.dealer_id = v_dealer
    where a.id is null
  ) then
    raise exception 'Una regla referencia una cuenta inexistente en el concesionario.' using errcode = '23503';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_rows) r
    join public.accounting_accounts a
      on a.id = btrim(r->>'account_id')::uuid
     and a.dealer_id = v_dealer
    where not a.is_active or not a.is_postable
  ) then
    raise exception 'Una regla usa una cuenta inactiva o no imputable.' using errcode = '23514';
  end if;

  insert into public.accounting_posting_rules (
    dealer_id, event_type, role, account_id, created_by
  )
  select
    v_dealer,
    btrim(r->>'event_type'),
    btrim(r->>'role'),
    btrim(r->>'account_id')::uuid,
    v_actor
  from jsonb_array_elements(p_rows) r
  on conflict (dealer_id, event_type, role)
  do update set account_id = excluded.account_id;

  return v_count;
end;
$function$;

revoke all on function public.save_accounting_posting_rules(uuid, jsonb) from public, anon;
grant execute on function public.save_accounting_posting_rules(uuid, jsonb) to authenticated, service_role;
