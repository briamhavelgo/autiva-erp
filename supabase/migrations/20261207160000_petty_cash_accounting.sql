-- Caja chica en contabilidad: configuración 100% parametrizable por caja, vales,
-- devolución de sobrantes, formalización (gasto menor o factura 606 sin doble asiento),
-- solicitud/aprobación segregada de reposición y pago bancario.

create table if not exists public.petty_cash_boxes (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  cash_box_id uuid not null unique references public.cash_boxes (id) on delete cascade,
  custodian_profile_id uuid not null references public.profiles (id) on delete restrict,
  supervisor_profile_id uuid references public.profiles (id) on delete restrict,
  permanent_fund_amount numeric(14, 2) not null check (permanent_fund_amount > 0),
  max_disbursement_amount numeric(14, 2) check (max_disbursement_amount is null or max_disbursement_amount > 0),
  replenishment_threshold_amount numeric(14, 2) check (replenishment_threshold_amount is null or replenishment_threshold_amount >= 0),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.petty_cash_replenishments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  petty_cash_box_id uuid not null references public.petty_cash_boxes (id) on delete cascade,
  cash_box_id uuid not null references public.cash_boxes (id) on delete cascade,
  request_date date not null default current_date,
  total_amount numeric(14, 2) not null check (total_amount > 0),
  currency public.currency not null default 'DOP',
  status text not null default 'pending_approval'
    check (status in ('pending_approval', 'approved', 'rejected', 'paid')),
  requested_by uuid not null references public.profiles (id) on delete restrict,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  rejection_reason text,
  bank_account_id uuid references public.bank_accounts (id) on delete set null,
  payment_reference text,
  paid_by uuid references public.profiles (id) on delete set null,
  paid_at timestamptz,
  bank_transaction_id uuid references public.transactions (id) on delete set null,
  cash_transaction_id uuid references public.transactions (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.petty_cash_disbursements (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  petty_cash_box_id uuid not null references public.petty_cash_boxes (id) on delete cascade,
  cash_box_id uuid not null references public.cash_boxes (id) on delete cascade,
  disbursement_date date not null default current_date,
  amount numeric(14, 2) not null check (amount > 0),
  returned_amount numeric(14, 2) not null default 0 check (returned_amount >= 0),
  net_amount numeric(14, 2) generated always as (amount - returned_amount) stored,
  currency public.currency not null default 'DOP',
  beneficiary text not null check (char_length(btrim(beneficiary)) >= 2),
  description text not null check (char_length(btrim(description)) >= 3),
  status text not null default 'pending_formalization'
    check (status in ('pending_formalization', 'formalized', 'replenished', 'voided')),
  formalization_kind text check (formalization_kind in ('minor_expense', 'supplier_606')),
  concept_id uuid references public.transaction_concepts (id) on delete set null,
  expense_account_id uuid references public.accounting_accounts (id) on delete set null,
  payable_id uuid references public.payables (id) on delete set null,
  supplier_tax_document_id uuid references public.supplier_tax_documents (id) on delete set null,
  transaction_id uuid references public.transactions (id) on delete set null,
  return_transaction_id uuid references public.transactions (id) on delete set null,
  replenishment_id uuid references public.petty_cash_replenishments (id) on delete set null,
  formalized_by uuid references public.profiles (id) on delete set null,
  formalized_at timestamptz,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  constraint petty_cash_disbursements_return_lte_amount check (returned_amount <= amount)
);

alter table public.petty_cash_boxes enable row level security;
alter table public.petty_cash_replenishments enable row level security;
alter table public.petty_cash_disbursements enable row level security;

create policy petty_cash_boxes_select on public.petty_cash_boxes
  for select to authenticated
  using (dealer_id = public.current_dealer_id());

create policy petty_cash_replenishments_select on public.petty_cash_replenishments
  for select to authenticated
  using (dealer_id = public.current_dealer_id());

create policy petty_cash_disbursements_select on public.petty_cash_disbursements
  for select to authenticated
  using (dealer_id = public.current_dealer_id());

-- Helper interno para crear un asiento balanceado en un período abierto.
create or replace function public.post_petty_cash_journal_entry(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_entry_date date,
  p_source_type text,
  p_source_id uuid,
  p_description text,
  p_currency public.currency,
  p_debit_account_id uuid,
  p_credit_account_id uuid,
  p_amount numeric
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_period_id uuid;
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may post petty cash entries' using errcode = '42501';
  end if;

  select p.id into v_period_id
  from public.accounting_periods p
  where p.dealer_id = p_dealer_id
    and p.status = 'open'
    and p_entry_date between p.starts_on and p.ends_on
  order by p.starts_on desc
  limit 1;

  if v_period_id is null then
    raise exception 'No hay un período contable abierto para la fecha del movimiento' using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    p_dealer_id, p_entry_date, p_description, p_source_type, p_source_id, p_actor_id
  )
  returning id into v_entry_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency, base_debit, base_credit, exchange_rate, memo
  ) values
    (p_dealer_id, v_entry_id, p_debit_account_id, p_amount, 0, p_currency, p_amount, 0, 1, p_description),
    (p_dealer_id, v_entry_id, p_credit_account_id, 0, p_amount, p_currency, 0, p_amount, 1, p_description);

  return v_entry_id;
end;
$function$;

revoke all on function public.post_petty_cash_journal_entry(uuid, uuid, date, text, uuid, text, public.currency, uuid, uuid, numeric) from public, anon, authenticated, service_role;
grant execute on function public.post_petty_cash_journal_entry(uuid, uuid, date, text, uuid, text, public.currency, uuid, uuid, numeric) to service_role;

create or replace function public.configure_petty_cash_box(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_cash_box_id uuid,
  p_custodian_profile_id uuid,
  p_supervisor_profile_id uuid,
  p_permanent_fund_amount numeric,
  p_max_disbursement_amount numeric default null,
  p_replenishment_threshold_amount numeric default null,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_cash_box public.cash_boxes%rowtype;
  v_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may configure petty cash' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_cash_box
  from public.cash_boxes c
  where c.id = p_cash_box_id and c.dealer_id = p_dealer_id;

  if not found or not v_cash_box.is_active then
    raise exception 'La caja seleccionada no existe o está inactiva' using errcode = '23514';
  end if;
  if v_cash_box.accounting_account_id is null then
    raise exception 'La caja debe tener una cuenta contable asignada para operar como caja chica' using errcode = '23514';
  end if;
  if p_permanent_fund_amount is null or p_permanent_fund_amount <= 0 then
    raise exception 'El fondo fijo debe ser mayor que cero' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.profiles p
    where p.id = p_custodian_profile_id and p.dealer_id = p_dealer_id and p.is_active
  ) then
    raise exception 'El custodio debe ser un usuario activo del concesionario' using errcode = '23514';
  end if;

  if p_supervisor_profile_id is not null and not exists (
    select 1 from public.profiles p
    where p.id = p_supervisor_profile_id and p.dealer_id = p_dealer_id and p.is_active
  ) then
    raise exception 'El supervisor debe ser un usuario activo del concesionario' using errcode = '23514';
  end if;

  insert into public.petty_cash_boxes (
    dealer_id, cash_box_id, custodian_profile_id, supervisor_profile_id,
    permanent_fund_amount, max_disbursement_amount, replenishment_threshold_amount,
    is_active, created_by
  ) values (
    p_dealer_id, p_cash_box_id, p_custodian_profile_id, p_supervisor_profile_id,
    p_permanent_fund_amount, p_max_disbursement_amount, p_replenishment_threshold_amount,
    coalesce(p_is_active, true), p_actor_id
  )
  on conflict (cash_box_id) do update
  set custodian_profile_id = excluded.custodian_profile_id,
      supervisor_profile_id = excluded.supervisor_profile_id,
      permanent_fund_amount = excluded.permanent_fund_amount,
      max_disbursement_amount = excluded.max_disbursement_amount,
      replenishment_threshold_amount = excluded.replenishment_threshold_amount,
      is_active = excluded.is_active,
      updated_at = now()
  returning id into v_id;

  return v_id;
end;
$function$;

revoke all on function public.configure_petty_cash_box(uuid, uuid, uuid, uuid, uuid, numeric, numeric, numeric, boolean) from public, anon, authenticated, service_role;
grant execute on function public.configure_petty_cash_box(uuid, uuid, uuid, uuid, uuid, numeric, numeric, numeric, boolean) to service_role;

create or replace function public.create_petty_cash_disbursement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_petty_cash_box_id uuid,
  p_amount numeric,
  p_disbursement_date date,
  p_beneficiary text,
  p_description text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_box public.petty_cash_boxes%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_tx_id uuid;
  v_disb_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may create petty cash disbursements' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_box
  from public.petty_cash_boxes b
  where b.id = p_petty_cash_box_id and b.dealer_id = p_dealer_id;

  if not found or not v_box.is_active then
    raise exception 'La caja chica no existe o está inactiva' using errcode = '23514';
  end if;

  select * into v_cash_box
  from public.cash_boxes c
  where c.id = v_box.cash_box_id and c.dealer_id = p_dealer_id
  for update;

  if not found or not v_cash_box.is_active or v_cash_box.open_at is null or v_cash_box.closed_at is not null then
    raise exception 'La caja chica debe estar abierta para registrar vales' using errcode = '23514';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'El monto del vale debe ser mayor que cero' using errcode = '22023';
  end if;
  if v_box.max_disbursement_amount is not null and p_amount > v_box.max_disbursement_amount then
    raise exception 'El monto supera el tope configurado por desembolso' using errcode = '23514';
  end if;
  if v_cash_box.balance < p_amount then
    raise exception 'Saldo insuficiente en la caja chica' using errcode = '23514';
  end if;

  insert into public.transactions (
    dealer_id, cash_box_id, type, amount, currency, date,
    counterparty, note, origin_type, created_by
  ) values (
    p_dealer_id, v_cash_box.id, 'expense', p_amount, v_cash_box.currency, p_disbursement_date,
    btrim(p_beneficiary), 'Vale caja chica: ' || btrim(p_description), 'automatic', p_actor_id
  )
  returning id into v_tx_id;

  insert into public.petty_cash_disbursements (
    dealer_id, petty_cash_box_id, cash_box_id, disbursement_date, amount,
    currency, beneficiary, description, transaction_id, created_by
  ) values (
    p_dealer_id, v_box.id, v_cash_box.id, p_disbursement_date, p_amount,
    v_cash_box.currency, btrim(p_beneficiary), btrim(p_description), v_tx_id, p_actor_id
  )
  returning id into v_disb_id;

  return v_disb_id;
end;
$function$;

revoke all on function public.create_petty_cash_disbursement(uuid, uuid, uuid, numeric, date, text, text) from public, anon, authenticated, service_role;
grant execute on function public.create_petty_cash_disbursement(uuid, uuid, uuid, numeric, date, text, text) to service_role;

create or replace function public.return_petty_cash_surplus(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_disbursement_id uuid,
  p_return_amount numeric
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_disb public.petty_cash_disbursements%rowtype;
  v_tx_id uuid;
  v_new_returned numeric(14, 2);
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may return petty cash surplus' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_disb
  from public.petty_cash_disbursements d
  where d.id = p_disbursement_id and d.dealer_id = p_dealer_id;

  if not found then
    raise exception 'El vale de caja chica no existe' using errcode = 'P0002';
  end if;

  perform 1 from public.cash_boxes c
  where c.id = v_disb.cash_box_id and c.dealer_id = p_dealer_id
  for update;

  select * into v_disb
  from public.petty_cash_disbursements d
  where d.id = p_disbursement_id and d.dealer_id = p_dealer_id
  for update;

  if v_disb.status <> 'pending_formalization' then
    raise exception 'Solo se puede devolver sobrante de vales pendientes de formalizar' using errcode = '23514';
  end if;
  if p_return_amount is null or p_return_amount <= 0 or (v_disb.returned_amount + p_return_amount) > v_disb.amount then
    raise exception 'El monto devuelto es inválido o supera el vale' using errcode = '22023';
  end if;

  insert into public.transactions (
    dealer_id, cash_box_id, type, amount, currency, date,
    counterparty, note, origin_type, created_by
  ) values (
    p_dealer_id, v_disb.cash_box_id, 'income', p_return_amount, v_disb.currency, current_date,
    v_disb.beneficiary, 'Devolución sobrante caja chica', 'automatic', p_actor_id
  )
  returning id into v_tx_id;

  v_new_returned := v_disb.returned_amount + p_return_amount;
  update public.petty_cash_disbursements
  set returned_amount = v_new_returned,
      return_transaction_id = v_tx_id,
      status = case when v_new_returned = v_disb.amount then 'voided' else status end
  where id = p_disbursement_id and dealer_id = p_dealer_id;
end;
$function$;

revoke all on function public.return_petty_cash_surplus(uuid, uuid, uuid, numeric) from public, anon, authenticated, service_role;
grant execute on function public.return_petty_cash_surplus(uuid, uuid, uuid, numeric) to service_role;

create or replace function public.formalize_petty_cash_disbursement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_disbursement_id uuid,
  p_kind text,
  p_concept_id uuid default null,
  p_expense_account_id uuid default null,
  p_payable_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_disb public.petty_cash_disbursements%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_payable public.payables%rowtype;
  v_account_id uuid;
  v_entry_id uuid;
  v_payment_id uuid;
  v_settled numeric(14, 2);
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may formalize petty cash' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_kind not in ('minor_expense', 'supplier_606') then
    raise exception 'Tipo de formalización inválido' using errcode = '22023';
  end if;

  select * into v_disb
  from public.petty_cash_disbursements d
  where d.id = p_disbursement_id and d.dealer_id = p_dealer_id
  for update;

  if not found or v_disb.status <> 'pending_formalization' then
    raise exception 'El vale no está pendiente de formalización' using errcode = '23514';
  end if;
  if v_disb.net_amount <= 0 then
    raise exception 'El monto neto a formalizar debe ser mayor que cero' using errcode = '23514';
  end if;

  select * into v_cash_box
  from public.cash_boxes c
  where c.id = v_disb.cash_box_id and c.dealer_id = p_dealer_id;

  if v_cash_box.accounting_account_id is null then
    raise exception 'La caja chica no tiene cuenta contable configurada' using errcode = '23514';
  end if;

  if p_kind = 'minor_expense' then
    if p_concept_id is not null then
      select * into v_concept
      from public.transaction_concepts c
      where c.id = p_concept_id and c.dealer_id = p_dealer_id and c.is_active;
      if not found or v_concept.account_id is null then
        raise exception 'El concepto seleccionado no está activo o no tiene cuenta contable asignada' using errcode = '23514';
      end if;
      v_account_id := v_concept.account_id;
    elsif p_expense_account_id is not null then
      select a.id into v_account_id
      from public.accounting_accounts a
      where a.id = p_expense_account_id and a.dealer_id = p_dealer_id and a.is_active and a.is_postable;
      if v_account_id is null then
        raise exception 'La cuenta de gasto seleccionada no es válida' using errcode = '23514';
      end if;
    else
      raise exception 'Selecciona un concepto o una cuenta de gasto para formalizar' using errcode = '22023';
    end if;

    v_entry_id := public.post_petty_cash_journal_entry(
      p_dealer_id, p_actor_id, v_disb.disbursement_date,
      'petty_cash_disbursement', v_disb.id,
      'Formalización caja chica: ' || v_disb.description,
      v_disb.currency, v_account_id, v_cash_box.accounting_account_id, v_disb.net_amount
    );

    update public.petty_cash_disbursements
    set status = 'formalized',
        formalization_kind = 'minor_expense',
        concept_id = p_concept_id,
        expense_account_id = v_account_id,
        formalized_by = p_actor_id,
        formalized_at = now()
    where id = v_disb.id;

    return v_entry_id;
  end if;

  -- Ruta 606: liquida la CxP de la factura sin duplicar el asiento de gasto.
  select * into v_payable
  from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;

  if not found or v_payable.status <> 'open' or v_payable.supplier_tax_document_id is null then
    raise exception 'La cuenta por pagar 606 no existe o no está abierta' using errcode = '23514';
  end if;
  if v_payable.currency <> v_disb.currency then
    raise exception 'La moneda de la factura 606 no coincide con la caja chica' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount), 0) into v_settled
  from public.payments p
  where p.payable_id = v_payable.id and p.record_status = 'active';

  if (v_payable.amount - v_settled) < v_disb.net_amount then
    raise exception 'El monto neto del vale supera el saldo pendiente de la factura 606' using errcode = '23514';
  end if;

  insert into public.payments (
    dealer_id, payable_id, amount, currency, method, date,
    cash_box_id, transaction_id, note, created_by
  ) values (
    p_dealer_id, v_payable.id, v_disb.net_amount, v_disb.currency, 'cash', v_disb.disbursement_date,
    v_disb.cash_box_id, v_disb.transaction_id, 'Pago caja chica: ' || v_disb.description, p_actor_id
  )
  returning id into v_payment_id;

  insert into public.supplier_tax_document_payments (
    dealer_id, supplier_tax_document_id, payment_id, payment_date, payment_form, amount_paid
  ) values (
    p_dealer_id, v_payable.supplier_tax_document_id, v_payment_id, v_disb.disbursement_date, 1, v_disb.net_amount
  );

  if (v_settled + v_disb.net_amount) >= v_payable.amount then
    update public.payables set status = 'paid' where id = v_payable.id;
  end if;

  v_entry_id := public.post_accounting_event(
    p_dealer_id, p_actor_id, 'supplier_payment', 'petty_cash_disbursement', v_disb.id,
    v_disb.disbursement_date, 'Pago factura 606 desde caja chica',
    jsonb_build_object('total', v_disb.net_amount, 'cash', v_disb.net_amount),
    v_disb.currency, null,
    jsonb_build_object('account_overrides', jsonb_build_object('cash', v_cash_box.accounting_account_id))
  );

  update public.petty_cash_disbursements
  set status = 'formalized',
      formalization_kind = 'supplier_606',
      payable_id = v_payable.id,
      supplier_tax_document_id = v_payable.supplier_tax_document_id,
      formalized_by = p_actor_id,
      formalized_at = now()
  where id = v_disb.id;

  return v_entry_id;
end;
$function$;

revoke all on function public.formalize_petty_cash_disbursement(uuid, uuid, uuid, text, uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.formalize_petty_cash_disbursement(uuid, uuid, uuid, text, uuid, uuid, uuid) to service_role;

create or replace function public.request_petty_cash_replenishment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_petty_cash_box_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_box public.petty_cash_boxes%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_total numeric(14, 2);
  v_repl_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may request replenishment' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_box
  from public.petty_cash_boxes b
  where b.id = p_petty_cash_box_id and b.dealer_id = p_dealer_id and b.is_active;

  if not found then
    raise exception 'La caja chica no existe o está inactiva' using errcode = '23514';
  end if;

  select * into v_cash_box from public.cash_boxes c where c.id = v_box.cash_box_id;

  select coalesce(sum(d.net_amount), 0) into v_total
  from public.petty_cash_disbursements d
  where d.petty_cash_box_id = v_box.id
    and d.dealer_id = p_dealer_id
    and d.status = 'formalized'
    and d.replenishment_id is null;

  if v_total <= 0 then
    raise exception 'No hay vales formalizados pendientes de reposición' using errcode = '22023';
  end if;

  insert into public.petty_cash_replenishments (
    dealer_id, petty_cash_box_id, cash_box_id, total_amount, currency, requested_by
  ) values (
    p_dealer_id, v_box.id, v_box.cash_box_id, v_total, v_cash_box.currency, p_actor_id
  )
  returning id into v_repl_id;

  update public.petty_cash_disbursements
  set replenishment_id = v_repl_id
  where petty_cash_box_id = v_box.id
    and dealer_id = p_dealer_id
    and status = 'formalized'
    and replenishment_id is null;

  return v_repl_id;
end;
$function$;

revoke all on function public.request_petty_cash_replenishment(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.request_petty_cash_replenishment(uuid, uuid, uuid) to service_role;

create or replace function public.decide_petty_cash_replenishment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_replenishment_id uuid,
  p_decision text,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_repl public.petty_cash_replenishments%rowtype;
  v_box public.petty_cash_boxes%rowtype;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may decide replenishment' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_decision not in ('approved', 'rejected') then
    raise exception 'Decisión de reposición inválida' using errcode = '22023';
  end if;

  select * into v_repl
  from public.petty_cash_replenishments r
  where r.id = p_replenishment_id and r.dealer_id = p_dealer_id
  for update;

  if not found or v_repl.status <> 'pending_approval' then
    raise exception 'La solicitud de reposición no está pendiente de aprobación' using errcode = '23514';
  end if;

  select * into v_box from public.petty_cash_boxes b where b.id = v_repl.petty_cash_box_id;

  if p_actor_id = v_repl.requested_by or p_actor_id = v_box.custodian_profile_id then
    raise exception 'El custodio o solicitante no puede aprobar ni rechazar su propia reposición' using errcode = '42501';
  end if;

  if p_decision = 'rejected' then
    update public.petty_cash_disbursements
    set replenishment_id = null
    where replenishment_id = v_repl.id and dealer_id = p_dealer_id;

    update public.petty_cash_replenishments
    set status = 'rejected',
        rejection_reason = nullif(btrim(coalesce(p_reason, '')), ''),
        approved_by = p_actor_id,
        approved_at = now()
    where id = v_repl.id;
  else
    update public.petty_cash_replenishments
    set status = 'approved',
        approved_by = p_actor_id,
        approved_at = now()
    where id = v_repl.id;
  end if;
end;
$function$;

revoke all on function public.decide_petty_cash_replenishment(uuid, uuid, uuid, text, text) from public, anon, authenticated, service_role;
grant execute on function public.decide_petty_cash_replenishment(uuid, uuid, uuid, text, text) to service_role;

create or replace function public.pay_petty_cash_replenishment(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_replenishment_id uuid,
  p_bank_account_id uuid,
  p_payment_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_repl public.petty_cash_replenishments%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_bank_tx_id uuid;
  v_cash_tx_id uuid;
  v_entry_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may pay replenishment' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_repl
  from public.petty_cash_replenishments r
  where r.id = p_replenishment_id and r.dealer_id = p_dealer_id
  for update;

  if not found or v_repl.status <> 'approved' then
    raise exception 'La reposición debe estar aprobada antes de pagarse' using errcode = '23514';
  end if;

  select * into v_bank
  from public.bank_accounts b
  where b.id = p_bank_account_id and b.dealer_id = p_dealer_id and b.is_active
  for update;

  if not found or v_bank.accounting_account_id is null or v_bank.currency <> v_repl.currency then
    raise exception 'La cuenta bancaria no es válida, está inactiva o no coincide en moneda' using errcode = '23514';
  end if;

  select * into v_cash_box
  from public.cash_boxes c
  where c.id = v_repl.cash_box_id and c.dealer_id = p_dealer_id
  for update;

  insert into public.transactions (
    dealer_id, bank_account_id, type, amount, currency, date,
    reference, note, origin_type, created_by
  ) values (
    p_dealer_id, v_bank.id, 'expense', v_repl.total_amount, v_repl.currency, current_date,
    nullif(btrim(coalesce(p_payment_reference, '')), ''), 'Reposición de caja chica', 'automatic', p_actor_id
  )
  returning id into v_bank_tx_id;

  insert into public.transactions (
    dealer_id, cash_box_id, type, amount, currency, date,
    reference, note, origin_type, created_by
  ) values (
    p_dealer_id, v_cash_box.id, 'income', v_repl.total_amount, v_repl.currency, current_date,
    nullif(btrim(coalesce(p_payment_reference, '')), ''), 'Reposición de caja chica', 'automatic', p_actor_id
  )
  returning id into v_cash_tx_id;

  v_entry_id := public.post_petty_cash_journal_entry(
    p_dealer_id, p_actor_id, current_date,
    'petty_cash_replenishment', v_repl.id,
    'Reposición de caja chica',
    v_repl.currency, v_cash_box.accounting_account_id, v_bank.accounting_account_id, v_repl.total_amount
  );

  update public.petty_cash_replenishments
  set status = 'paid',
      bank_account_id = v_bank.id,
      payment_reference = nullif(btrim(coalesce(p_payment_reference, '')), ''),
      paid_by = p_actor_id,
      paid_at = now(),
      bank_transaction_id = v_bank_tx_id,
      cash_transaction_id = v_cash_tx_id
  where id = v_repl.id;

  update public.petty_cash_disbursements
  set status = 'replenished'
  where replenishment_id = v_repl.id and dealer_id = p_dealer_id;

  return v_entry_id;
end;
$function$;

revoke all on function public.pay_petty_cash_replenishment(uuid, uuid, uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.pay_petty_cash_replenishment(uuid, uuid, uuid, uuid, text) to service_role;
