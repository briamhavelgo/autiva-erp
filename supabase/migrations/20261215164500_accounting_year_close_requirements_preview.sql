-- Tarjeta #17: mensajes en español para requisitos mensuales + preview anual con close_open_periods

create or replace function private.accounting_period_close_requirements(p_period_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $function$
declare
  v_period public.accounting_periods%rowtype;
  v_requirement jsonb;
  v_requirements jsonb := '[]'::jsonb;
  v_import_id uuid;
  v_import_exists boolean;
  v_role text;
  v_role_label text;
  v_account_id uuid;
  v_auxiliary numeric;
  v_control numeric;
  v_draft_count integer;
  v_pending_count integer;
  v_profile_active boolean;
  v_blocked boolean := false;
begin
  select * into v_period
  from public.accounting_periods
  where id = p_period_id;

  if not found then
    raise exception 'Período no encontrado.' using errcode = '22023';
  end if;

  v_profile_active := public.has_active_accounting_profile(v_period.dealer_id);
  v_requirement := jsonb_build_object(
    'id', 'profile_active',
    'label', 'Perfil contable activo',
    'status', case when v_profile_active then 'satisfied' else 'blocking' end,
    'message', case when v_profile_active
      then 'El perfil contable está activo y vigente.'
      else 'Activa un perfil contable vigente antes de cerrar.'
    end
  );
  v_requirements := v_requirements || jsonb_build_array(v_requirement);

  if v_period.status <> 'open' then
    v_requirements := v_requirements || jsonb_build_array(jsonb_build_object(
      'id', 'period_open',
      'label', 'Período abierto',
      'status', 'blocking',
      'message', 'Solo se puede cerrar un período abierto.'
    ));
  end if;

  select count(*)::integer into v_draft_count
  from public.journal_entries e
  where e.dealer_id = v_period.dealer_id
    and e.entry_date <= v_period.ends_on
    and e.status = 'draft';

  if v_draft_count > 0 then
    v_requirements := v_requirements || jsonb_build_array(jsonb_build_object(
      'id', 'draft_entries',
      'label', 'Asientos en borrador',
      'status', 'blocking',
      'message', format('Hay %s asiento(s) en borrador hasta la fecha de corte.', v_draft_count)
    ));
  end if;

  select count(*)::integer into v_pending_count
  from public.accounting_event_outbox e
  where e.dealer_id = v_period.dealer_id
    and e.entry_date <= v_period.ends_on
    and e.status in ('pending', 'failed');

  if v_pending_count > 0 then
    v_requirements := v_requirements || jsonb_build_array(jsonb_build_object(
      'id', 'pending_events',
      'label', 'Eventos contables pendientes',
      'status', 'blocking',
      'message', format('Hay %s evento(s) pendiente(s) o fallido(s) hasta la fecha de corte.', v_pending_count)
    ));
  end if;

  select i.id into v_import_id
  from public.accounting_auxiliary_imports i
  where i.dealer_id = v_period.dealer_id
    and i.period_id = v_period.id
    and i.cut_date = v_period.ends_on
  order by i.version desc
  limit 1;
  v_import_exists := found;

  foreach v_role in array array[
    'accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory'
  ] loop
    v_role_label := case v_role
      when 'accounts_receivable' then 'Cuentas por cobrar'
      when 'accounts_payable' then 'Cuentas por pagar'
      when 'cash' then 'Caja'
      when 'bank' then 'Banco'
      else 'Inventario'
    end;

    v_requirement := jsonb_build_object(
      'id', 'auxiliary:' || v_role,
      'label', v_role_label
    );

    select r.account_id into v_account_id
    from public.accounting_posting_rules r
    where r.dealer_id = v_period.dealer_id and r.role = v_role
    order by r.account_id
    limit 1;

    if not found then
      v_requirement := v_requirement || jsonb_build_object(
        'status', 'blocking',
        'message', format('Asigna una cuenta de control para %s.', v_role_label)
      );
    elsif exists (
      select 1
      from public.accounting_posting_rules r
      join public.accounting_accounts a
        on a.dealer_id = r.dealer_id and a.id = r.account_id
      where r.dealer_id = v_period.dealer_id
        and r.role = v_role
        and (
          not a.is_active or not a.is_postable
          or a.type <> case when v_role = 'accounts_payable'
            then 'liability'::public.accounting_account_type
            else 'asset'::public.accounting_account_type
          end
        )
    ) or exists (
      select 1
      from public.accounting_posting_rules r
      where r.dealer_id = v_period.dealer_id
        and r.role = v_role
        and r.account_id in (
          select r2.account_id
          from public.accounting_posting_rules r2
          where r2.dealer_id = v_period.dealer_id
            and r2.role in ('accounts_receivable', 'accounts_payable', 'cash', 'bank', 'inventory')
          group by r2.account_id
          having count(distinct r2.role) > 1
        )
    ) then
      v_requirement := v_requirement || jsonb_build_object(
        'status', 'blocking',
        'message', 'La cuenta de control está inactiva, no es imputable, tiene tipo incompatible o representa varios auxiliares.',
        'detail', jsonb_build_object('type', 'account', 'id', v_account_id)
      );
    elsif not v_import_exists then
      v_requirement := v_requirement || jsonb_build_object(
        'status', 'blocking',
        'message', format('Importa el auxiliar %s al corte exacto del período (%s).', v_role_label, v_period.ends_on)
      );
    else
      select coalesce(sum(l.base_amount), 0) into v_auxiliary
      from public.accounting_auxiliary_import_lines l
      where l.dealer_id = v_period.dealer_id
        and l.import_id = v_import_id
        and l.role = v_role;

      select coalesce(sum(l.base_debit - l.base_credit), 0) into v_control
      from public.journal_lines l
      join public.journal_entries e on e.dealer_id = l.dealer_id and e.id = l.entry_id
      where l.dealer_id = v_period.dealer_id
        and e.entry_date <= v_period.ends_on
        and e.status in ('posted', 'reversed')
        and l.account_id in (
          select distinct r.account_id
          from public.accounting_posting_rules r
          where r.dealer_id = v_period.dealer_id and r.role = v_role
        );

      if v_role = 'accounts_payable' then
        v_control := -v_control;
      end if;

      if round(v_control, 2) <> round(v_auxiliary, 2) then
        v_requirement := v_requirement || jsonb_build_object(
          'status', 'blocking',
          'message', format(
            'La conciliación de %s no coincide: auxiliar %s, cuenta de control %s.',
            v_role_label, round(v_auxiliary, 2), round(v_control, 2)
          ),
          'detail', jsonb_build_object('type', 'account', 'id', v_account_id)
        );
      else
        v_requirement := v_requirement || jsonb_build_object(
          'status', 'satisfied',
          'message', format('El auxiliar %s está conciliado al corte del período.', v_role_label)
        );
      end if;
    end if;

    v_requirements := v_requirements || jsonb_build_array(v_requirement);
  end loop;

  select exists (
    select 1
    from jsonb_array_elements(v_requirements) r
    where r->>'status' = 'blocking'
  ) into v_blocked;

  return jsonb_build_object(
    'period_id', v_period.id,
    'period_name', v_period.name,
    'starts_on', v_period.starts_on,
    'ends_on', v_period.ends_on,
    'can_close', not v_blocked,
    'requirements', v_requirements
  );
end;
$function$;

revoke all on function private.accounting_period_close_requirements(uuid)
  from public, anon, authenticated, service_role;

create or replace function public.preview_accounting_year_close(
  p_dealer_id uuid,
  p_fiscal_year integer,
  p_expected_result_account_id uuid,
  p_close_open_periods boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_base jsonb;
  v_configured_account_id uuid;
  v_requirements jsonb := '[]'::jsonb;
  v_period_closures jsonb := '[]'::jsonb;
  v_blocking_reasons jsonb := '[]'::jsonb;
  v_can_close boolean;
  v_period record;
  v_period_preview jsonb;
  v_req jsonb;
  v_start_date date;
  v_end_date date;
  v_profile_active boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may preview accounting year close' using errcode = '42501';
  end if;

  select s.default_result_account_id into v_configured_account_id
  from public.dealer_accounting_settings s
  where s.dealer_id = p_dealer_id;

  if p_expected_result_account_id is not null and v_configured_account_id is distinct from p_expected_result_account_id then
    raise exception 'La cuenta de resultado cambió; regenera la vista previa.' using errcode = '22023';
  end if;

  v_base := public.preview_accounting_year_close(p_dealer_id, p_fiscal_year);
  v_can_close := coalesce((v_base->>'can_close')::boolean, false);
  v_blocking_reasons := coalesce(v_base->'blocking_reasons', '[]'::jsonb);

  v_profile_active := public.has_active_accounting_profile(p_dealer_id);
  v_requirements := v_requirements || jsonb_build_array(jsonb_build_object(
    'id', 'profile_active',
    'label', 'Perfil contable activo',
    'status', case when v_profile_active then 'satisfied' else 'blocking' end,
    'message', case when v_profile_active
      then 'El perfil contable está activo y vigente.'
      else 'Activa un perfil contable vigente antes de cerrar.'
    end
  ));

  v_requirements := v_requirements || jsonb_build_array(jsonb_build_object(
    'id', 'result_account',
    'label', 'Cuenta de resultado acumulado',
    'status', case when v_configured_account_id is not null then 'satisfied' else 'blocking' end,
    'message', case when v_configured_account_id is not null
      then 'La cuenta de resultado acumulado está configurada.'
      else 'Configura la cuenta de resultado acumulado antes de cerrar.'
    end
  ));

  if coalesce(p_close_open_periods, false) then
    v_start_date := make_date(p_fiscal_year, 1, 1);
    v_end_date := make_date(p_fiscal_year, 12, 31);

    for v_period in
      select p.id
      from public.accounting_periods p
      where p.dealer_id = p_dealer_id
        and p.status = 'open'
        and coalesce(p.is_adjustment, false) = false
        and p.starts_on <= v_end_date
        and p.ends_on >= v_start_date
      order by p.starts_on, p.id
    loop
      v_period_preview := private.accounting_period_close_requirements(v_period.id);
      v_period_closures := v_period_closures || jsonb_build_array(v_period_preview);
      if not coalesce((v_period_preview->>'can_close')::boolean, false) then
        v_can_close := false;
        for v_req in select value from jsonb_array_elements(v_period_preview->'requirements') loop
          if v_req->>'status' = 'blocking' then
            v_blocking_reasons := v_blocking_reasons || jsonb_build_array(
              format('%s: %s', v_period_preview->>'period_name', v_req->>'message')
            );
          end if;
        end loop;
      end if;
    end loop;
  end if;

  return v_base || jsonb_build_object(
    'can_close', v_can_close,
    'blocking_reasons', v_blocking_reasons,
    'requirements', v_requirements,
    'period_closures', v_period_closures
  );
end;
$function$;

revoke all on function public.preview_accounting_year_close(uuid, integer, uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.preview_accounting_year_close(uuid, integer, uuid, boolean)
  to service_role;
