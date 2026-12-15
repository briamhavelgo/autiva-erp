-- Bank charge types, per-type accounting accounts, and links to origin check/transfer

create table if not exists public.bank_charge_type_accounts (
  dealer_id uuid not null references public.dealers(id) on delete cascade,
  charge_type text not null check (charge_type in ('tax_015', 'bank_fee', 'other_charge')),
  accounting_account_id uuid not null references public.accounting_accounts(id) on delete restrict,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  primary key (dealer_id, charge_type)
);

alter table public.bank_charge_type_accounts enable row level security;

drop policy if exists bank_charge_type_accounts_select on public.bank_charge_type_accounts;
create policy bank_charge_type_accounts_select on public.bank_charge_type_accounts
  for select to authenticated
  using (
    (
      dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'viewer', 'finance']))
    )
    or (select public.is_superadmin())
  );

drop policy if exists bank_charge_type_accounts_write on public.bank_charge_type_accounts;
create policy bank_charge_type_accounts_write on public.bank_charge_type_accounts
  for all to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  )
  with check (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );

grant select, insert, update, delete on public.bank_charge_type_accounts to authenticated;
grant all on public.bank_charge_type_accounts to service_role;

create or replace function public.guard_bank_charge_type_account()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_acc record;
begin
  select dealer_id, is_active, is_postable
    into v_acc
    from public.accounting_accounts
   where id = new.accounting_account_id;

  if not found or v_acc.dealer_id <> new.dealer_id then
    raise exception 'La cuenta contable no pertenece al dealer.';
  end if;

  if not v_acc.is_active or not v_acc.is_postable then
    raise exception 'La cuenta contable debe estar activa y ser posteable.';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists bank_charge_type_accounts_guard on public.bank_charge_type_accounts;
create trigger bank_charge_type_accounts_guard
  before insert or update on public.bank_charge_type_accounts
  for each row
  execute function public.guard_bank_charge_type_account();

-- Extend public.transactions for bank_charge_type and linked_transaction_id
alter table public.transactions
  add column if not exists bank_charge_type text
    check (bank_charge_type is null or bank_charge_type in ('tax_015', 'bank_fee', 'other_charge')),
  add column if not exists linked_transaction_id uuid;

alter table public.transactions
  drop constraint if exists transactions_linked_transaction_fkey;

alter table public.transactions
  add constraint transactions_linked_transaction_fkey
  foreign key (dealer_id, linked_transaction_id)
  references public.transactions (dealer_id, id)
  on delete restrict;

alter table public.transactions
  drop constraint if exists transactions_bank_charge_details_check;

alter table public.transactions
  add constraint transactions_bank_charge_details_check
  check (
    (
      (bank_charge_type is null and linked_transaction_id is null)
      or document_kind = 'bank_charge'
    )
    and (linked_transaction_id is null or linked_transaction_id <> id)
  );

create index if not exists transactions_bank_charges_idx
  on public.transactions (dealer_id, bank_account_id, bank_charge_type, date desc)
  where document_kind = 'bank_charge';

create index if not exists transactions_linked_transaction_idx
  on public.transactions (dealer_id, linked_transaction_id)
  where linked_transaction_id is not null;

create or replace function public.guard_bank_charge_link()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_origin record;
begin
  if new.linked_transaction_id is null then
    return new;
  end if;

  select dealer_id, document_kind, bank_account_id, currency
    into v_origin
    from public.transactions
   where id = new.linked_transaction_id;

  if not found or v_origin.dealer_id <> new.dealer_id then
    raise exception 'El documento origen enlazado no existe en este dealer.';
  end if;

  if v_origin.document_kind not in ('check', 'transfer') then
    raise exception 'Un cargo bancario solo se puede enlazar a un cheque o transferencia.';
  end if;

  if v_origin.bank_account_id is distinct from new.bank_account_id then
    raise exception 'El cargo bancario debe pertenecer a la misma cuenta bancaria del cheque o transferencia.';
  end if;

  if v_origin.currency is distinct from new.currency then
    raise exception 'El cargo bancario debe tener la misma moneda que el cheque o transferencia.';
  end if;

  return new;
end;
$$;

drop trigger if exists transactions_bank_charge_link_guard on public.transactions;
create trigger transactions_bank_charge_link_guard
  before insert or update on public.transactions
  for each row
  execute function public.guard_bank_charge_link();

-- Update create_bank_charge_credit_from_line_inner and wrapper to accept p_bank_charge_type & p_linked_transaction_id
drop function if exists public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text);
drop function if exists public.create_bank_charge_credit_from_line_inner(uuid, uuid, uuid, uuid, text, text, text);

create or replace function public.create_bank_charge_credit_from_line_inner(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_line_id uuid,
  p_concept_id uuid default null,
  p_counterparty text default null,
  p_ncf text default null,
  p_note text default null,
  p_bank_charge_type text default null,
  p_linked_transaction_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_line record;
  v_statement record;
  v_bank record;
  v_concept record;
  v_doc_kind text;
  v_tx_type text;
  v_amount numeric;
  v_ncf text := nullif(btrim(coalesce(p_ncf, '')), '');
  v_counterparty text := nullif(btrim(coalesce(p_counterparty, '')), '');
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_charge_type text := nullif(btrim(coalesce(p_bank_charge_type, '')), '');
  v_posting_account_id uuid := null;
  v_tx_id uuid;
  v_je_id uuid := null;
begin
  select * into v_line
    from public.bank_statement_lines
   where id = p_line_id
     and dealer_id = p_dealer_id
   for update;

  if not found then
    raise exception 'Línea de estado de cuenta no encontrada.';
  end if;

  if v_line.status <> 'unmatched' then
    raise exception 'La línea ya está conciliada o descartada.';
  end if;

  select * into v_statement
    from public.bank_statements
   where id = v_line.statement_id
     and dealer_id = p_dealer_id;

  select * into v_bank
    from public.bank_accounts
   where id = v_statement.bank_account_id
     and dealer_id = p_dealer_id;

  if v_line.debit_cents > 0 and v_line.credit_cents = 0 then
    v_doc_kind := 'bank_charge';
    v_tx_type := 'expense';
    v_amount := round((v_line.debit_cents::numeric / 100.0), 2);
  elsif v_line.credit_cents > 0 and v_line.debit_cents = 0 then
    v_doc_kind := 'bank_credit';
    v_tx_type := 'income';
    v_amount := round((v_line.credit_cents::numeric / 100.0), 2);
  else
    raise exception 'La línea no tiene un importe válido de débito o crédito.';
  end if;

  if v_doc_kind <> 'bank_charge' then
    v_charge_type := null;
    p_linked_transaction_id := null;
  end if;

  if p_concept_id is not null then
    select * into v_concept
      from public.transaction_concepts
     where id = p_concept_id
       and dealer_id = p_dealer_id
       and is_active = true;
    if not found then
      raise exception 'Concepto contable no encontrado o inactivo.';
    end if;
    v_posting_account_id := v_concept.account_id;
  end if;

  if v_posting_account_id is null and v_doc_kind = 'bank_charge' and v_charge_type is not null then
    select accounting_account_id into v_posting_account_id
      from public.bank_charge_type_accounts
     where dealer_id = p_dealer_id
       and charge_type = v_charge_type;
  end if;

  insert into public.transactions (
    dealer_id,
    bank_account_id,
    type,
    amount,
    currency,
    date,
    counterparty,
    note,
    document_kind,
    ncf,
    concept_id,
    bank_charge_type,
    linked_transaction_id,
    created_by
  ) values (
    p_dealer_id,
    v_bank.id,
    v_tx_type,
    v_amount,
    v_bank.currency,
    v_line.posted_date,
    coalesce(v_counterparty, v_bank.name),
    coalesce(v_note, v_line.description),
    v_doc_kind,
    v_ncf,
    p_concept_id,
    v_charge_type,
    p_linked_transaction_id,
    p_actor_id
  )
  returning id into v_tx_id;

  update public.bank_statement_lines
     set status = 'matched',
         matched_transaction_id = v_tx_id
   where id = v_line.id;

  if v_posting_account_id is not null then
    v_je_id := public.post_manual_transaction(v_tx_id, v_posting_account_id, null);
  end if;

  return jsonb_build_object(
    'transaction_id', v_tx_id,
    'journal_entry_id', v_je_id,
    'document_kind', v_doc_kind,
    'amount', v_amount
  );
end;
$$;

revoke all on function public.create_bank_charge_credit_from_line_inner(uuid, uuid, uuid, uuid, text, text, text, text, uuid) from public, anon, authenticated;

create or replace function public.create_bank_charge_credit_from_line(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_line_id uuid,
  p_concept_id uuid default null,
  p_counterparty text default null,
  p_ncf text default null,
  p_note text default null,
  p_bank_charge_type text default null,
  p_linked_transaction_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_result jsonb;
  v_tx_id uuid;
  v_bank_account_id uuid;
  v_posted_date date;
begin
  select bs.bank_account_id, bsl.posted_date
    into v_bank_account_id, v_posted_date
    from public.bank_statement_lines bsl
    join public.bank_statements bs on bs.id = bsl.statement_id
   where bsl.id = p_line_id
     and bsl.dealer_id = p_dealer_id;

  if found then
    perform public.assert_bank_reconciliation_open(p_dealer_id, v_bank_account_id, v_posted_date);
  end if;

  v_result := public.create_bank_charge_credit_from_line_inner(
    p_dealer_id,
    p_actor_id,
    p_line_id,
    p_concept_id,
    p_counterparty,
    p_ncf,
    p_note,
    p_bank_charge_type,
    p_linked_transaction_id
  );

  v_tx_id := (v_result ->> 'transaction_id')::uuid;
  if v_tx_id is not null then
    insert into public.bank_statement_line_matches (
      dealer_id,
      statement_line_id,
      transaction_id,
      created_by
    ) values (
      p_dealer_id,
      p_line_id,
      v_tx_id,
      p_actor_id
    )
    on conflict do nothing;
  end if;

  return v_result;
end;
$$;

revoke all on function public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.create_bank_charge_credit_from_line(uuid, uuid, uuid, uuid, text, text, text, text, uuid) to service_role;
