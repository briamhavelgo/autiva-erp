-- Terminal outbox events do not block period/year close; reconciliation exposes superseded explicitly.

create or replace function public.close_accounting_period(p_period_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid;
  v_period public.accounting_periods%rowtype;
  v_import_id uuid;
  v_role text;
  v_auxiliary numeric;
  v_control numeric;
begin
  select dealer_id into v_dealer_id from public.accounting_periods where id = p_period_id;
  if not found then raise exception 'Período no encontrado.' using errcode = '22023'; end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_period from public.accounting_periods where id = p_period_id for update;
  if not found or v_period.dealer_id is distinct from v_dealer_id then
    raise exception 'Período no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_role(array['owner', 'admin', 'manager', 'finance'])
    or v_period.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para cerrar períodos.' using errcode = '42501';
  end if;
  if v_period.status <> 'open' then
    raise exception 'Solo un período abierto se puede cerrar.' using errcode = '23514';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo de cierre es obligatorio.' using errcode = '22023';
  end if;
  if not public.has_active_accounting_profile(v_period.dealer_id) then
    raise exception 'El dealer no tiene perfil contable activo.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.journal_entries e
    where e.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status = 'draft'
  ) then
    raise exception 'Hay asientos en borrador hasta la fecha de corte; contabilízalos o cancélalos antes de cerrar.'
      using errcode = '23514';
  end if;
  if exists (
    select 1 from public.accounting_event_outbox e
    where e.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status in ('pending', 'failed')
  ) then
    raise exception 'Hay eventos contables pendientes o fallidos hasta la fecha de corte.' using errcode = '23514';
  end if;
  select i.id into v_import_id
  from public.accounting_auxiliary_imports i
  where i.dealer_id = v_period.dealer_id
    and i.period_id = v_period.id
    and i.cut_date = v_period.ends_on
  order by i.version desc
  limit 1
  for update;
  if not found then
    raise exception 'Falta importar los auxiliares al corte exacto del período.' using errcode = '23514';
  end if;
  if exists (
    select 1
    from public.accounting_posting_rules r
    join public.accounting_accounts a on a.dealer_id = r.dealer_id and a.id = r.account_id
    where r.dealer_id = v_period.dealer_id
      and r.role in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')
      and (
        not a.is_active or not a.is_postable
        or a.type <> case when r.role = 'accounts_payable'
          then 'liability'::public.accounting_account_type
          else 'asset'::public.accounting_account_type end
      )
  ) then
    raise exception 'Una cuenta de control está inactiva, no es imputable o tiene tipo incompatible.' using errcode = '23514';
  end if;
  if exists (
    select r.account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_period.dealer_id
      and r.role in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')
    group by r.account_id
    having count(distinct r.role) > 1
  ) then
    raise exception 'Una cuenta de control no puede representar varios auxiliares.' using errcode = '23514';
  end if;
  foreach v_role in array array['accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory'] loop
    if not exists (
      select 1 from public.accounting_posting_rules r
      where r.dealer_id = v_period.dealer_id and r.role = v_role
    ) then
      raise exception 'Falta asignar una cuenta de control para el rol %.', v_role using errcode = '23514';
    end if;
    select coalesce(sum(l.base_amount), 0) into v_auxiliary
    from public.accounting_auxiliary_import_lines l
    where l.dealer_id = v_period.dealer_id and l.import_id = v_import_id and l.role = v_role;
    select coalesce(sum(l.base_debit - l.base_credit), 0) into v_control
    from public.journal_lines l
    join public.journal_entries e on e.dealer_id = l.dealer_id and e.id = l.entry_id
    where l.dealer_id = v_period.dealer_id
      and e.entry_date <= v_period.ends_on
      and e.status in ('posted', 'reversed')
      and l.account_id in (
        select distinct r.account_id from public.accounting_posting_rules r
        where r.dealer_id = v_period.dealer_id and r.role = v_role
      );
    if v_role = 'accounts_payable' then v_control := -v_control; end if;
    if round(v_control, 2) <> round(v_auxiliary, 2) then
      raise exception 'Conciliación fallida para %: auxiliar %, control % (tolerancia 0).',
        v_role, v_auxiliary, v_control using errcode = '23514';
    end if;
  end loop;
  update public.accounting_periods
  set status = 'closed', closed_at = now(), closed_by = auth.uid(), close_reason = btrim(p_reason)
  where id = p_period_id and dealer_id = v_dealer_id;
  insert into public.audit_logs (dealer_id, actor_id, action, entity, entity_id, meta)
  values (v_dealer_id, auth.uid(), 'update', 'accounting_period', p_period_id::text,
    jsonb_build_object('event', 'close', 'reason', btrim(p_reason), 'auxiliary_import_id', v_import_id));
end;
$function$;

create or replace function public.preview_accounting_year_close_with_account(
  p_dealer_id uuid,
  p_fiscal_year integer,
  p_result_account_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bounds record;
  v_source_id uuid;
  v_existing uuid;
  v_draft_count integer := 0;
  v_pending_outbox integer := 0;
  v_open_periods integer := 0;
  v_has_open_closing_period boolean := false;
  v_income numeric := 0;
  v_expense numeric := 0;
  v_net numeric := 0;
  v_lines jsonb := '[]'::jsonb;
  v_reasons text[] := array[]::text[];
  v_result_account record;
  v_acc record;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Solo el servicio interno puede previsualizar el cierre anual.' using errcode = '42501';
  end if;

  select * into v_bounds from public.compute_fiscal_year_bounds(p_dealer_id, p_fiscal_year);
  v_source_id := ('00000000-0000-0000-0000-' || lpad(p_fiscal_year::text, 12, '0'))::uuid;

  select id into v_existing
  from public.journal_entries
  where dealer_id = p_dealer_id
    and source_type = 'year_close'
    and source_id = v_source_id
    and reversal_of is null
    and status <> 'reversed';

  select id, code, name, type, is_active, is_postable
  into v_result_account
  from public.accounting_accounts
  where id = p_result_account_id and dealer_id = p_dealer_id;

  if not found or v_result_account.type <> 'equity' or not v_result_account.is_active or not v_result_account.is_postable then
    v_reasons := array_append(v_reasons, 'La cuenta de resultado debe ser patrimonio activa e imputable.');
  end if;

  select count(*) into v_open_periods
  from public.accounting_periods
  where dealer_id = p_dealer_id
    and status = 'open'
    and starts_on <= v_bounds.ends_on
    and ends_on >= v_bounds.starts_on;

  select exists (
    select 1
    from public.accounting_periods
    where dealer_id = p_dealer_id
      and status = 'open'
      and v_bounds.ends_on between starts_on and ends_on
  ) into v_has_open_closing_period;

  if not v_has_open_closing_period then
    v_reasons := array_append(v_reasons, 'Debe existir un período abierto (regular o de ajuste) que cubra ' || v_bounds.ends_on::text || '.');
  end if;

  select count(*) into v_draft_count
  from public.journal_entries
  where dealer_id = p_dealer_id
    and status = 'draft'
    and entry_date between v_bounds.starts_on and v_bounds.ends_on;
  if v_draft_count > 0 then
    v_reasons := array_append(v_reasons, 'Hay ' || v_draft_count || ' asiento(s) en borrador dentro del año fiscal.');
  end if;

  select count(*) into v_pending_outbox
  from public.accounting_event_outbox
  where dealer_id = p_dealer_id
    and status in ('pending', 'failed')
    and entry_date between v_bounds.starts_on and v_bounds.ends_on;
  if v_pending_outbox > 0 then
    v_reasons := array_append(v_reasons, 'Hay ' || v_pending_outbox || ' evento(s) contables pendientes o fallidos dentro del año fiscal.');
  end if;

  if v_existing is not null then
    v_reasons := array_append(v_reasons, 'El año fiscal ya tiene un cierre anual activo.');
  end if;

  for v_acc in
    select
      a.id,
      a.code,
      a.name,
      a.type,
      round(sum(l.base_debit - l.base_credit), 2) as net
    from public.journal_lines l
    join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.dealer_id = p_dealer_id
      and e.status in ('posted', 'reversed')
      and e.entry_date between v_bounds.starts_on and v_bounds.ends_on
      and a.type in ('income', 'expense')
    group by a.id, a.code, a.name, a.type
    having round(sum(l.base_debit - l.base_credit), 2) <> 0
    order by a.code
  loop
    if v_acc.type = 'income' then
      v_income := v_income + (-v_acc.net);
    else
      v_expense := v_expense + v_acc.net;
    end if;

    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'account_id', v_acc.id,
      'code', v_acc.code,
      'name', v_acc.name,
      'debit', case when v_acc.net < 0 then round(-v_acc.net, 2) else 0 end,
      'credit', case when v_acc.net > 0 then round(v_acc.net, 2) else 0 end,
      'memo', 'Cierre anual ' || p_fiscal_year
    ));
  end loop;

  v_net := round(v_income - v_expense, 2);
  if v_income = 0 and v_expense = 0 then
    v_reasons := array_append(v_reasons, 'El año fiscal no tiene resultados para cerrar.');
  elsif v_net <> 0 and v_result_account.id is not null then
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'account_id', v_result_account.id,
      'code', v_result_account.code,
      'name', v_result_account.name,
      'debit', case when v_net < 0 then round(-v_net, 2) else 0 end,
      'credit', case when v_net > 0 then round(v_net, 2) else 0 end,
      'memo', 'Resultado del ejercicio ' || p_fiscal_year
    ));
  end if;

  return jsonb_build_object(
    'fiscal_year', p_fiscal_year,
    'starts_on', v_bounds.starts_on,
    'ends_on', v_bounds.ends_on,
    'start_month', v_bounds.start_month,
    'total_income', round(v_income, 2),
    'total_expense', round(v_expense, 2),
    'net_income', v_net,
    'draft_count', v_draft_count,
    'pending_outbox_count', v_pending_outbox,
    'open_periods_count', v_open_periods,
    'has_open_closing_period', v_has_open_closing_period,
    'existing_close_entry_id', v_existing,
    'can_close', coalesce(array_length(v_reasons, 1), 0) = 0,
    'blocking_reasons', to_jsonb(v_reasons),
    'lines', v_lines
  );
end;
$function$;

create or replace function public.close_accounting_year_with_account(
  p_dealer_id uuid,
  p_year integer,
  p_result_account_id uuid,
  p_reason text,
  p_actor_id uuid default null,
  p_close_open_periods boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bounds record;
  v_source_id uuid;
  v_existing uuid;
  v_entry_id uuid;
  v_income numeric := 0;
  v_expense numeric := 0;
  v_net numeric := 0;
  v_account record;
  v_period record;
  v_debit numeric := 0;
  v_credit numeric := 0;
  v_actor uuid := coalesce(p_actor_id, auth.uid());
begin
  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':posting', 0));
  if p_year < 2000 or p_year > 9999 then
    raise exception 'Año contable inválido.' using errcode = '22023';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'El motivo del cierre anual es obligatorio.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.accounting_accounts
    where id = p_result_account_id and dealer_id = p_dealer_id
      and type = 'equity' and is_active and is_postable
  ) then
    raise exception 'La cuenta de resultado debe ser patrimonio activa e imputable.' using errcode = '23514';
  end if;

  select * into v_bounds from public.compute_fiscal_year_bounds(p_dealer_id, p_year);

  v_source_id := ('00000000-0000-0000-0000-' || lpad(p_year::text, 12, '0'))::uuid;
  select id into v_existing from public.journal_entries
  where dealer_id = p_dealer_id
    and source_type = 'year_close'
    and source_id = v_source_id
    and reversal_of is null
    and status <> 'reversed';
  if v_existing is not null then
    return v_existing;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_dealer_id::text || ':year:' || p_year::text, 0));

  if not exists (
    select 1 from public.accounting_periods
    where dealer_id = p_dealer_id and status = 'open'
      and v_bounds.ends_on between starts_on and ends_on
  ) then
    raise exception 'No hay períodos abiertos para el cierre anual.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.journal_entries
    where dealer_id = p_dealer_id and status = 'draft'
      and entry_date between v_bounds.starts_on and v_bounds.ends_on
  ) then
    raise exception 'El cierre anual requiere resolver los asientos en borrador.' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.accounting_event_outbox
    where dealer_id = p_dealer_id and status in ('pending', 'failed')
      and entry_date between v_bounds.starts_on and v_bounds.ends_on
  ) then
    raise exception 'El cierre anual requiere resolver los eventos contables pendientes.' using errcode = '23514';
  end if;

  select
    coalesce(sum(case when a.type = 'income' then -x.net else 0 end), 0),
    coalesce(sum(case when a.type = 'expense' then x.net else 0 end), 0)
  into v_income, v_expense
  from (
    select l.account_id, round(sum(l.base_debit - l.base_credit), 2) as net
    from public.journal_lines l
    join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.dealer_id = p_dealer_id
      and e.status in ('posted', 'reversed')
      and e.entry_date between v_bounds.starts_on and v_bounds.ends_on
      and a.type in ('income', 'expense')
    group by l.account_id
  ) x
  join public.accounting_accounts a on a.id = x.account_id and a.dealer_id = p_dealer_id;

  v_net := round(v_income - v_expense, 2);
  if v_income = 0 and v_expense = 0 then
    raise exception 'El año no tiene resultados para cerrar.' using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, reason, source_type, source_id, created_by
  ) values (
    p_dealer_id, v_bounds.ends_on, 'Cierre anual ' || p_year, btrim(p_reason),
    'year_close', v_source_id, v_actor
  ) returning id into v_entry_id;

  for v_account in
    select a.id, a.type, round(sum(l.base_debit - l.base_credit), 2) as net
    from public.journal_lines l
    join public.journal_entries e on e.id = l.entry_id and e.dealer_id = l.dealer_id
    join public.accounting_accounts a on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.dealer_id = p_dealer_id
      and e.status in ('posted', 'reversed')
      and e.entry_date between v_bounds.starts_on and v_bounds.ends_on
      and a.type in ('income', 'expense')
    group by a.id, a.type
    having round(sum(l.base_debit - l.base_credit), 2) <> 0
  loop
    if v_account.net < 0 then
      insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
      values (p_dealer_id, v_entry_id, v_account.id, round(-v_account.net, 2), 0, 'DOP', round(-v_account.net, 2), 0, 'Cierre anual');
      v_debit := v_debit + round(-v_account.net, 2);
    else
      insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
      values (p_dealer_id, v_entry_id, v_account.id, 0, round(v_account.net, 2), 'DOP', 0, round(v_account.net, 2), 'Cierre anual');
      v_credit := v_credit + round(v_account.net, 2);
    end if;
  end loop;

  if v_net > 0 then
    insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
    values (p_dealer_id, v_entry_id, p_result_account_id, 0, v_net, 'DOP', 0, v_net, 'Resultado del ejercicio');
    v_credit := v_credit + v_net;
  elsif v_net < 0 then
    insert into public.journal_lines (dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, memo)
    values (p_dealer_id, v_entry_id, p_result_account_id, -v_net, 0, 'DOP', -v_net, 0, 'Resultado del ejercicio');
    v_debit := v_debit + (-v_net);
  end if;

  if round(v_debit, 2) <> round(v_credit, 2) then
    raise exception 'El cierre anual no está balanceado.' using errcode = '23514';
  end if;

  perform public.post_journal_entry(v_entry_id);

  if coalesce(p_close_open_periods, false) then
    for v_period in
      select id from public.accounting_periods
      where dealer_id = p_dealer_id and status = 'open'
        and starts_on <= v_bounds.ends_on
        and ends_on >= v_bounds.starts_on
      order by starts_on, is_adjustment
    loop
      perform public.close_accounting_period(v_period.id, p_reason);
    end loop;
  end if;

  return v_entry_id;
end;
$function$;

create or replace function public.get_accounting_event_reconciliation(
  p_from date default null,
  p_to date default null
)
returns table (
  event_scope text,
  source_type text,
  source_id uuid,
  document_no text,
  event_date date,
  currency public.currency,
  expected_amount numeric,
  posted_amount numeric,
  outbox_status text,
  last_error text,
  journal_entry_id uuid,
  entry_no bigint,
  vehicle_id uuid,
  customer_id uuid,
  invoice_id uuid,
  reconciliation_status text
)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer uuid := public.current_dealer_id();
begin
  if auth.role() <> 'service_role' then
    if v_dealer is null or not public.has_role(array['owner', 'admin', 'manager', 'finance']) then
      raise exception 'No tienes permisos para consultar la conciliación contable.' using errcode = '42501';
    end if;
  end if;

  return query
  with ops as (
    select
      'Factura'::text as event_scope,
      'invoice_revenue'::text as source_type,
      i.id as source_id,
      i.invoice_no as document_no,
      i.issue_date as event_date,
      i.currency,
      case when i.status = 'cancelled' then 0::numeric else i.total end as expected_amount,
      o.vehicle_id,
      coalesce(i.customer_id, o.customer_id) as customer_id,
      i.id as invoice_id
    from public.invoices i
    left join public.sale_orders o
      on o.id = i.order_id and o.dealer_id = i.dealer_id
    where i.dealer_id = v_dealer
      and (
        i.status <> 'cancelled'
        or exists (
          select 1
          from public.journal_entries live
          where live.dealer_id = i.dealer_id
            and live.source_type = 'invoice_revenue'
            and live.source_id = i.id
            and live.reversal_of is null
            and live.status = 'posted'
        )
        or exists (
          select 1 from public.accounting_event_outbox superseded
          where superseded.dealer_id = i.dealer_id
            and superseded.source_type = 'invoice_revenue'
            and superseded.source_id = i.id
            and superseded.status = 'superseded'
        )
      )
      and (p_from is null or i.issue_date >= p_from)
      and (p_to is null or i.issue_date <= p_to)

    union all

    select
      'Costo de venta'::text as event_scope,
      'invoice_cost'::text as source_type,
      sp.invoice_id as source_id,
      coalesce(i.invoice_no, sp.invoice_id::text) as document_no,
      sp.recognized_at as event_date,
      sp.sale_currency as currency,
      case when i.status = 'cancelled' then 0::numeric else sp.cost_amount end as expected_amount,
      sp.vehicle_id,
      coalesce(i.customer_id, o.customer_id) as customer_id,
      sp.invoice_id
    from public.sale_profitability sp
    left join public.invoices i
      on i.id = sp.invoice_id and i.dealer_id = sp.dealer_id
    left join public.sale_orders o
      on o.id = sp.sale_order_id and o.dealer_id = sp.dealer_id
    where sp.dealer_id = v_dealer
      and sp.sale_kind = 'own'
      and coalesce(sp.cost_amount, 0) > 0
      and (
        i.status is distinct from 'cancelled'
        or exists (
          select 1
          from public.journal_entries live
          where live.dealer_id = sp.dealer_id
            and live.source_type = 'invoice_cost'
            and live.source_id = sp.invoice_id
            and live.reversal_of is null
            and live.status = 'posted'
        )
        or exists (
          select 1 from public.accounting_event_outbox superseded
          where superseded.dealer_id = sp.dealer_id
            and superseded.source_type = 'invoice_cost'
            and superseded.source_id = sp.invoice_id
            and superseded.status = 'superseded'
        )
      )
      and (p_from is null or sp.recognized_at >= p_from)
      and (p_to is null or sp.recognized_at <= p_to)

    union all

    select
      'Costo de vehículo'::text as event_scope,
      'vehicle_cost_component'::text as source_type,
      c.id as source_id,
      coalesce(nullif(c.document_ref, ''), o.description) as document_no,
      o.entry_date as event_date,
      o.currency,
      c.amount as expected_amount,
      coalesce(o.vehicle_id, c.vehicle_id) as vehicle_id,
      o.customer_id,
      o.invoice_id
    from public.accounting_event_outbox o
    join public.vehicle_cost_components c
      on c.dealer_id = o.dealer_id and c.id = o.source_id
    where o.dealer_id = v_dealer
      and o.source_type = 'vehicle_cost_component'
      and o.event_type = case c.capitalization
        when 'capitalize' then 'vehicle_cost_capitalized'
        when 'expense' then 'vehicle_cost_expensed'
      end
      and (p_from is null or o.entry_date >= p_from)
      and (p_to is null or o.entry_date <= p_to)

    union all

    select
      'Ajuste COGS de vehículo'::text as event_scope,
      'vehicle_cost_cogs_adjustment'::text as source_type,
      c.id as source_id,
      coalesce(i.invoice_no, nullif(c.document_ref, ''), o.description) as document_no,
      o.entry_date as event_date,
      o.currency,
      c.base_amount as expected_amount,
      coalesce(o.vehicle_id, c.vehicle_id) as vehicle_id,
      o.customer_id,
      o.invoice_id
    from public.accounting_event_outbox o
    join public.vehicle_cost_components c
      on c.dealer_id = o.dealer_id and c.id = o.source_id
    left join public.invoices i
      on i.id = o.invoice_id and i.dealer_id = o.dealer_id
    where o.dealer_id = v_dealer
      and o.source_type = 'vehicle_cost_cogs_adjustment'
      and o.event_type = 'cost_of_sale'
      and (p_from is null or o.entry_date >= p_from)
      and (p_to is null or o.entry_date <= p_to)

    union all

    select
      'Cobro'::text as event_scope,
      'payment_collection'::text as source_type,
      p.id as source_id,
      coalesce(nullif(btrim(p.note), ''), p.method || ' · ' || left(p.id::text, 8)) as document_no,
      p.date as event_date,
      p.currency,
      (p.amount + coalesce(p.itbis_retained, 0)) as expected_amount,
      o.vehicle_id,
      coalesce(r.customer_id, o.customer_id) as customer_id,
      inv.id as invoice_id
    from public.payments p
    left join public.receivables r
      on r.id = p.receivable_id and r.dealer_id = p.dealer_id
    left join public.sale_orders o
      on o.id = coalesce(p.sale_order_id, r.sale_order_id) and o.dealer_id = p.dealer_id
    left join lateral (
      select i.id
      from public.invoices i
      where i.dealer_id = p.dealer_id and i.order_id = o.id
      order by i.created_at desc
      limit 1
    ) inv on true
    where p.dealer_id = v_dealer
      and p.record_status = 'active'
      and p.payable_id is null
      and (
        p.receivable_id is not null
        or (p.sale_order_id is not null and coalesce(o.sale_type::text, 'financed') = 'financed')
      )
      and (p_from is null or p.date >= p_from)
      and (p_to is null or p.date <= p_to)
  ),
  matched as (
    select
      ops.*,
      ob.status as outbox_status,
      ob.last_error,
      je.id as journal_entry_id,
      je.entry_no,
      coalesce(sum(jl.debit), 0) as posted_amount
    from ops
    left join lateral (
      select o.status, o.last_error
      from public.accounting_event_outbox o
      where o.dealer_id = v_dealer
        and o.source_type = ops.source_type
        and o.source_id = ops.source_id
      order by
        case o.status when 'failed' then 0 when 'pending' then 1 when 'superseded' then 2 else 3 end,
        o.created_at desc
      limit 1
    ) ob on true
    left join public.journal_entries je
      on je.dealer_id = v_dealer
     and je.source_type = ops.source_type
     and je.source_id = ops.source_id
     and je.reversal_of is null
     and je.status = 'posted'
    left join public.journal_lines jl
      on jl.dealer_id = je.dealer_id
     and jl.entry_id = je.id
    group by
      ops.event_scope, ops.source_type, ops.source_id, ops.document_no,
      ops.event_date, ops.currency, ops.expected_amount, ops.vehicle_id,
      ops.customer_id, ops.invoice_id, ob.status, ob.last_error, je.id, je.entry_no
  )
  select
    m.event_scope,
    m.source_type,
    m.source_id,
    m.document_no,
    m.event_date,
    m.currency,
    m.expected_amount,
    m.posted_amount,
    m.outbox_status,
    m.last_error,
    m.journal_entry_id,
    m.entry_no,
    m.vehicle_id,
    m.customer_id,
    m.invoice_id,
    case
      when m.journal_entry_id is not null and round(m.posted_amount, 2) = round(m.expected_amount, 2) then 'reconciled'
      when m.journal_entry_id is not null then 'amount_mismatch'
      when m.outbox_status = 'failed' then 'failed'
      when m.outbox_status = 'pending' then 'pending'
      when m.outbox_status = 'superseded' then 'superseded'
      else 'missing'
    end as reconciliation_status
  from matched m
  order by m.event_date desc, m.event_scope, m.document_no;
end;
$function$;

revoke all on function public.get_accounting_event_reconciliation(date, date) from public, anon;
grant execute on function public.get_accounting_event_reconciliation(date, date) to authenticated, service_role;
