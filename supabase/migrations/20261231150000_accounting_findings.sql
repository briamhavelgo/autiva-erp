create table public.journal_document_sequences (
  dealer_id uuid primary key references public.dealers(id) on delete cascade,
  last_number bigint not null check (last_number > 0)
);

alter table public.journal_document_sequences enable row level security;
revoke all on public.journal_document_sequences from public, anon, authenticated;

create function public.assign_journal_document_number()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_number bigint;
begin
  if new.status <> 'draft' or new.source_type is not null or nullif(btrim(new.document_number), '') is not null then
    return new;
  end if;

  loop
    insert into public.journal_document_sequences as sequences (dealer_id, last_number)
    values (new.dealer_id, 1)
    on conflict (dealer_id) do update set last_number = sequences.last_number + 1
    returning last_number into v_number;

    new.document_number := 'AS-' || lpad(v_number::text, greatest(5, length(v_number::text)), '0');
    exit when not exists (
      select 1 from public.journal_entries
      where dealer_id = new.dealer_id and document_number = new.document_number
    );
  end loop;

  return new;
end;
$$;

revoke all on function public.assign_journal_document_number() from public, anon, authenticated;

create trigger journal_entries_assign_document_number
before insert or update of document_number on public.journal_entries
for each row execute function public.assign_journal_document_number();

alter table public.supplier_tax_documents
  add column note text check (char_length(note) <= 1000);

create index supplier_tax_documents_active_supplier_ncf_idx
on public.supplier_tax_documents (dealer_id, supplier_id, ncf)
where record_status = 'active' and supplier_id is not null;

create function public.guard_supplier_linked_ncf()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.record_status <> 'active' or new.supplier_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and
    (new.dealer_id, new.supplier_id, new.ncf, new.record_status)
      is not distinct from (old.dealer_id, old.supplier_id, old.ncf, old.record_status)
  then
    return new;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.dealer_id::text || ':' || new.supplier_id::text || ':' || new.ncf, 0)
  );
  if exists (
    select 1 from public.supplier_tax_documents d
    where d.dealer_id = new.dealer_id and d.supplier_id = new.supplier_id
      and d.ncf = new.ncf and d.record_status = 'active' and d.id <> new.id
  ) then
    raise exception 'Ese NCF ya está registrado para este proveedor' using errcode = '23505';
  end if;
  return new;
end;
$$;

revoke all on function public.guard_supplier_linked_ncf() from public, anon, authenticated;

create trigger supplier_tax_documents_guard_linked_ncf
before insert or update of dealer_id, supplier_id, ncf, record_status on public.supplier_tax_documents
for each row execute function public.guard_supplier_linked_ncf();

create or replace function public.create_payable_for_supplier_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total numeric(14, 2);
begin
  if new.record_status <> 'active' or new.payment_mode is null or new.purchase_order_id is not null
    or new.document_kind = 'credit_note'
  then
    return new;
  end if;

  v_total := coalesce(new.amount_goods, 0) + coalesce(new.amount_services, 0)
    + coalesce(new.itbis_facturado, 0) + coalesce(new.isc, 0)
    + coalesce(new.other_taxes, 0) + coalesce(new.legal_tip, 0);
  if v_total <= 0 then
    return new;
  end if;

  insert into public.payables (
    dealer_id, supplier_id, description, amount, currency, status, due_date, supplier_tax_document_id
  ) values (
    new.dealer_id, new.supplier_id,
    coalesce(nullif(btrim(new.note), ''),
      (case when new.document_kind = 'debit_note' then 'Nota de débito ' else 'Factura ' end) || new.ncf),
    v_total, new.currency, 'open', coalesce(new.due_date, new.issue_date), new.id
  );
  return new;
end;
$$;

revoke all on function public.create_payable_for_supplier_document() from public, anon, authenticated;

alter table public.bank_reconciliations
  add column deposits_in_transit_cents bigint,
  add column outstanding_checks_cents bigint;

create function public.snapshot_bank_reconciliation_pending()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status <> 'closed' then
    return new;
  end if;

  select coalesce(sum(round(t.amount * 100)) filter (where t.type = 'income' and t.document_kind = 'standard'), 0),
         coalesce(sum(round(t.amount * 100)) filter (where t.type = 'expense' and t.document_kind = 'check'), 0)
    into new.deposits_in_transit_cents, new.outstanding_checks_cents
  from public.transactions t
  where t.dealer_id = new.dealer_id
    and t.bank_account_id = new.bank_account_id
    and t.record_status = 'active'
    and t.date <= new.cutoff_date
    and not exists (
      select 1 from public.bank_statement_line_matches m
      join public.bank_statement_lines l on l.id = m.statement_line_id and l.dealer_id = m.dealer_id
      where m.dealer_id = new.dealer_id and m.transaction_id = t.id
        and l.status = 'matched' and l.posted_on <= new.cutoff_date
    )
    and not exists (
      select 1 from public.bank_statement_lines l
      where l.dealer_id = new.dealer_id and l.matched_transaction_id = t.id
        and l.status = 'matched' and l.posted_on <= new.cutoff_date
    );
  return new;
end;
$$;

revoke all on function public.snapshot_bank_reconciliation_pending() from public, anon, authenticated;

create trigger bank_reconciliations_snapshot_pending
before insert or update of status, cutoff_date on public.bank_reconciliations
for each row execute function public.snapshot_bank_reconciliation_pending();
