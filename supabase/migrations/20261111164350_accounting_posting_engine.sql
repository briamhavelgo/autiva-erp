-- Motor de posting idempotente y cola durable de eventos contables.
-- Nace sin reglas activas: si falta una regla, el evento queda failed y visible.

create or replace function public.accounting_posting_side(p_event text, p_role text)
returns text
language sql
immutable
set search_path = ''
as $function$
  select case
    when p_event = 'sale_credit' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'sale_credit' and p_role in ('sales_revenue', 'tax_payable') then 'credit'
    when p_event = 'sale_cash' and p_role in ('cash', 'bank') then 'debit'
    when p_event = 'sale_cash' and p_role in ('sales_revenue', 'tax_payable') then 'credit'
    when p_event = 'cost_of_sale' and p_role = 'cost_of_sales' then 'debit'
    when p_event = 'cost_of_sale' and p_role = 'inventory' then 'credit'
    when p_event = 'purchase_credit' and p_role = 'inventory' then 'debit'
    when p_event = 'purchase_credit' and p_role = 'tax_receivable' then 'debit'
    when p_event = 'purchase_credit' and p_role = 'accounts_payable' then 'credit'
    when p_event = 'supplier_payment_withholding' and p_role = 'accounts_payable' then 'debit'
    when p_event = 'supplier_payment_withholding' and p_role in ('cash', 'bank', 'withholding_payable') then 'credit'
    when p_event = 'customer_collection' and p_role in ('cash', 'bank') then 'debit'
    when p_event = 'customer_collection' and p_role = 'accounts_receivable' then 'credit'
    when p_event = 'consignment_sale' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'consignment_sale' and p_role in ('consignment_payable', 'commission_income') then 'credit'
    when p_event = 'commission_accrued' and p_role = 'commission_expense' then 'debit'
    when p_event = 'commission_accrued' and p_role = 'commission_payable' then 'credit'
    when p_event = 'commission_paid' and p_role = 'commission_payable' then 'debit'
    when p_event = 'commission_paid' and p_role in ('cash', 'bank') then 'credit'
    when p_event = 'interest_income' and p_role = 'accounts_receivable' then 'debit'
    when p_event = 'interest_income' and p_role = 'interest_income' then 'credit'
    when p_event = 'transfer' and p_role = 'bank' then 'debit'
    when p_event = 'transfer' and p_role = 'cash' then 'credit'
    when p_event = 'credit_note' and p_role in ('sales_revenue', 'tax_payable') then 'debit'
    when p_event = 'credit_note' and p_role = 'accounts_receivable' then 'credit'
    else null
  end
$function$;

alter table public.accounting_posting_rules
  add column side text;

update public.accounting_posting_rules
set side = public.accounting_posting_side(event_type, role)
where side is null;

alter table public.accounting_posting_rules
  alter column side set not null,
  add constraint accounting_posting_rules_side_check check (side in ('debit', 'credit'));

create or replace function public.set_accounting_posting_rule_side()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  new.side := coalesce(new.side, public.accounting_posting_side(new.event_type, new.role));
  if new.side is null then
    raise exception 'La combinación evento/rol no tiene un lado contable definido.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

create trigger accounting_posting_rules_side
before insert or update of event_type, role on public.accounting_posting_rules
for each row execute function public.set_accounting_posting_rule_side();

create table public.accounting_event_outbox (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  event_type text not null,
  source_type text not null,
  source_id uuid not null,
  entry_date date not null,
  description text not null,
  amounts jsonb not null default '{}'::jsonb,
  currency public.currency not null default 'DOP',
  exchange_rate numeric(18, 6),
  metadata jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  attempts integer not null default 0,
  last_error text,
  processed_entry_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (dealer_id, event_type, source_type, source_id),
  foreign key (dealer_id, processed_entry_id)
    references public.journal_entries (dealer_id, id) on delete restrict,
  constraint accounting_event_outbox_status_check check (status in ('pending', 'processed', 'failed')),
  constraint accounting_event_outbox_attempts_check check (attempts >= 0),
  constraint accounting_event_outbox_source_check check (char_length(btrim(source_type)) > 0),
  constraint accounting_event_outbox_currency_rate_check check (currency = 'DOP' or exchange_rate > 0)
);

create index accounting_event_outbox_pending_idx
  on public.accounting_event_outbox (dealer_id, status, created_at);

create trigger accounting_event_outbox_updated_at
before update on public.accounting_event_outbox
for each row execute function public.set_updated_at();

alter table public.accounting_event_outbox enable row level security;
revoke all on public.accounting_event_outbox from public, anon, authenticated;
grant select on public.accounting_event_outbox to authenticated;
grant all on public.accounting_event_outbox to service_role;

create policy accounting_event_outbox_select on public.accounting_event_outbox
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());

create or replace function public.post_accounting_event(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_event_type text,
  p_source_type text,
  p_source_id uuid,
  p_entry_date date,
  p_description text,
  p_amounts jsonb,
  p_currency public.currency,
  p_exchange_rate numeric default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_entry_id uuid;
  v_existing uuid;
  v_rule_count integer;
  v_rule record;
  v_amount numeric;
  v_rate numeric := coalesce(p_exchange_rate, 1);
  v_lines integer := 0;
  v_debit numeric := 0;
  v_credit numeric := 0;
  v_base_debit numeric := 0;
  v_base_credit numeric := 0;
  v_optional boolean;
begin
  if p_dealer_id is null or p_source_id is null or p_source_type is null or btrim(p_source_type) = '' then
    raise exception 'Evento contable incompleto.' using errcode = '22023';
  end if;
  if p_entry_date is null or p_currency is null or p_currency not in ('DOP', 'USD') then
    raise exception 'Fecha o moneda contable inválida.' using errcode = '22023';
  end if;
  if p_currency = 'USD' and (p_exchange_rate is null or p_exchange_rate <= 0) then
    raise exception 'La tasa de cambio USD debe ser mayor que cero.' using errcode = '22023';
  end if;
  if p_amounts is null or jsonb_typeof(p_amounts) is distinct from 'object' then
    raise exception 'Los importes contables deben ser un objeto.' using errcode = '22023';
  end if;

  select id into v_existing
  from public.journal_entries
  where dealer_id = p_dealer_id
    and source_type = p_source_type
    and source_id = p_source_id
    and reversal_of is null;
  if v_existing is not null then
    return v_existing;
  end if;

  select count(*) into v_rule_count
  from public.accounting_posting_rules
  where dealer_id = p_dealer_id and event_type = p_event_type;
  if v_rule_count = 0 then
    raise exception 'No hay reglas contables para el evento %.', p_event_type using errcode = '23514';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, source_type, source_id, created_by
  ) values (
    p_dealer_id, p_entry_date, btrim(p_description), p_source_type, p_source_id, p_actor_id
  ) returning id into v_entry_id;

  for v_rule in
    select role, account_id, side
    from public.accounting_posting_rules
    where dealer_id = p_dealer_id and event_type = p_event_type
    order by role
  loop
    v_amount := nullif(btrim(p_amounts->>v_rule.role), '')::numeric;
    v_optional := v_rule.role in ('tax_payable', 'tax_receivable', 'withholding_payable');
    if v_amount is null or v_amount = 0 then
      if v_optional then
        continue;
      end if;
      raise exception 'Falta el importe del rol % para el evento %.', v_rule.role, p_event_type using errcode = '23514';
    end if;
    if v_amount < 0 then
      raise exception 'El importe de % no puede ser negativo.', v_rule.role using errcode = '23514';
    end if;

    insert into public.journal_lines (
      dealer_id, entry_id, account_id, debit, credit, currency,
      base_debit, base_credit, exchange_rate, memo
    ) values (
      p_dealer_id, v_entry_id, v_rule.account_id,
      case when v_rule.side = 'debit' then v_amount else 0 end,
      case when v_rule.side = 'credit' then v_amount else 0 end,
      p_currency,
      case when v_rule.side = 'debit' then round(v_amount * v_rate, 2) else 0 end,
      case when v_rule.side = 'credit' then round(v_amount * v_rate, 2) else 0 end,
      case when p_currency = 'USD' then p_exchange_rate else null end,
      p_description
    );
    v_lines := v_lines + 1;
    if v_rule.side = 'debit' then
      v_debit := v_debit + v_amount;
      v_base_debit := v_base_debit + round(v_amount * v_rate, 2);
    else
      v_credit := v_credit + v_amount;
      v_base_credit := v_base_credit + round(v_amount * v_rate, 2);
    end if;
  end loop;

  if v_lines < 2 or round(v_debit, 2) <> round(v_credit, 2) or round(v_base_debit, 2) <> round(v_base_credit, 2) then
    raise exception 'El evento % no produce un asiento balanceado.', p_event_type using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.journal_lines l
    join public.accounting_accounts a
      on a.id = l.account_id and a.dealer_id = l.dealer_id
    where l.entry_id = v_entry_id and l.dealer_id = p_dealer_id
      and (not a.is_active or not a.is_postable)
  ) then
    raise exception 'El evento usa una cuenta inactiva o no imputable.' using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.accounting_periods p
    where p.dealer_id = p_dealer_id and p.status = 'open'
      and p.starts_on <= p_entry_date and p.ends_on >= p_entry_date
  ) then
    raise exception 'No hay un período abierto para la fecha del evento.' using errcode = '23514';
  end if;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = p_actor_id
  where id = v_entry_id;
  return v_entry_id;
end;
$function$;

create or replace function public.enqueue_accounting_event(
  p_dealer_id uuid,
  p_event_type text,
  p_source_type text,
  p_source_id uuid,
  p_entry_date date,
  p_description text,
  p_amounts jsonb,
  p_currency public.currency,
  p_exchange_rate numeric default null,
  p_metadata jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
begin
  insert into public.accounting_event_outbox (
    dealer_id, event_type, source_type, source_id, entry_date, description,
    amounts, currency, exchange_rate, metadata
  ) values (
    p_dealer_id, p_event_type, p_source_type, p_source_id, p_entry_date,
    btrim(p_description), coalesce(p_amounts, '{}'::jsonb), p_currency,
    p_exchange_rate, coalesce(p_metadata, '{}'::jsonb)
  )
  on conflict (dealer_id, event_type, source_type, source_id)
  do update set
    entry_date = excluded.entry_date,
    description = excluded.description,
    amounts = excluded.amounts,
    currency = excluded.currency,
    exchange_rate = excluded.exchange_rate,
    metadata = excluded.metadata,
    updated_at = now()
  returning id into v_id;
  return v_id;
end;
$function$;

create or replace function public.process_accounting_event(p_outbox_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_event public.accounting_event_outbox%rowtype;
  v_entry uuid;
begin
  select * into v_event
  from public.accounting_event_outbox
  where id = p_outbox_id
  for update;
  if not found then
    raise exception 'Evento contable no encontrado.' using errcode = '22023';
  end if;
  if v_event.status = 'processed' and v_event.processed_entry_id is not null then
    return v_event.processed_entry_id;
  end if;

  begin
    v_entry := public.post_accounting_event(
      v_event.dealer_id, NULL, v_event.event_type, v_event.source_type,
      v_event.source_id, v_event.entry_date, v_event.description,
      v_event.amounts, v_event.currency, v_event.exchange_rate, v_event.metadata
    );
    update public.accounting_event_outbox
    set status = 'processed', attempts = attempts + 1, last_error = null,
        processed_entry_id = v_entry, updated_at = now()
    where id = p_outbox_id;
    return v_entry;
  exception when others then
    update public.accounting_event_outbox
    set status = 'failed', attempts = attempts + 1, last_error = sqlerrm,
        updated_at = now()
    where id = p_outbox_id;
    return null;
  end;
end;
$function$;

create or replace function public.retry_accounting_event(p_outbox_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  update public.accounting_event_outbox
  set status = 'pending', last_error = null, updated_at = now()
  where id = p_outbox_id and status in ('failed', 'pending');
end;
$function$;

create or replace function public.process_pending_accounting_events(p_dealer_id uuid, p_limit integer default 50)
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select id from public.accounting_event_outbox
    where dealer_id = p_dealer_id and status in ('pending', 'failed') and attempts < 5
    order by created_at
    limit greatest(1, least(p_limit, 200))
  loop
    if public.process_accounting_event(v_id) is not null then
      v_count := v_count + 1;
    end if;
  end loop;
  return v_count;
end;
$function$;

revoke all on function public.accounting_posting_side(text, text) from public, anon, authenticated;
revoke all on function public.set_accounting_posting_rule_side() from public, anon, authenticated;
revoke all on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb) from public, anon, authenticated;
revoke all on function public.enqueue_accounting_event(uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb) from public, anon, authenticated;
revoke all on function public.process_accounting_event(uuid) from public, anon, authenticated;
revoke all on function public.retry_accounting_event(uuid) from public, anon, authenticated;
revoke all on function public.process_pending_accounting_events(uuid, integer) from public, anon, authenticated;
grant execute on function public.post_accounting_event(uuid, uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb) to service_role;
grant execute on function public.enqueue_accounting_event(uuid, text, text, uuid, date, text, jsonb, public.currency, numeric, jsonb) to service_role;
grant execute on function public.process_accounting_event(uuid) to service_role;
grant execute on function public.retry_accounting_event(uuid) to service_role;
grant execute on function public.process_pending_accounting_events(uuid, integer) to service_role;
