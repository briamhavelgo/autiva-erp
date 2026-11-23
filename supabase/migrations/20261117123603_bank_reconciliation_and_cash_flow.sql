-- Bank statement imports and bank reconciliation lines (#48, reopening C-12).
-- Multi-tenant isolated by dealer_id with composite foreign keys, idempotent SHA-256
-- per active import, and full actor/timestamp/reason auditability.

alter table public.bank_accounts
  drop constraint if exists bank_accounts_dealer_id_id_unique,
  add constraint bank_accounts_dealer_id_id_unique unique (dealer_id, id);

alter table public.transactions
  drop constraint if exists transactions_dealer_id_id_unique,
  add constraint transactions_dealer_id_id_unique unique (dealer_id, id);

alter table public.journal_entries
  drop constraint if exists journal_entries_dealer_id_id_unique,
  add constraint journal_entries_dealer_id_id_unique unique (dealer_id, id);

create table public.bank_statement_imports (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  bank_account_id uuid not null,
  file_name text not null,
  file_sha256 text not null,
  currency public.currency not null,
  timezone text not null default 'America/Santo_Domingo',
  status text not null default 'imported',
  total_lines integer not null default 0,
  imported_by uuid references public.profiles (id) on delete set null,
  imported_at timestamptz not null default now(),
  reversed_by uuid references public.profiles (id) on delete set null,
  reversed_at timestamptz,
  reversal_reason text,
  unique (dealer_id, id),
  constraint bank_statement_imports_bank_fkey foreign key (dealer_id, bank_account_id)
    references public.bank_accounts (dealer_id, id) on delete cascade,
  constraint bank_statement_imports_file_name_check check (char_length(btrim(file_name)) > 0),
  constraint bank_statement_imports_sha_check check (file_sha256 ~ '^[0-9a-f]{64}$'),
  constraint bank_statement_imports_status_check check (status in ('imported', 'reconciled', 'reversed')),
  constraint bank_statement_imports_total_lines_check check (total_lines >= 0),
  constraint bank_statement_imports_reversal_check check (
    status <> 'reversed'
    or (reversed_by is not null and reversed_at is not null and char_length(btrim(coalesce(reversal_reason, ''))) > 0)
  )
);

create index bank_statement_imports_dealer_bank_idx
  on public.bank_statement_imports (dealer_id, bank_account_id, imported_at desc);

create unique index bank_statement_imports_active_sha_uidx
  on public.bank_statement_imports (dealer_id, bank_account_id, file_sha256)
  where status <> 'reversed';

create table public.bank_statement_lines (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null,
  import_id uuid not null,
  bank_account_id uuid not null,
  line_no integer not null,
  posted_on date not null,
  description text not null,
  reference text,
  debit_cents bigint not null default 0,
  credit_cents bigint not null default 0,
  balance_cents bigint,
  currency public.currency not null,
  line_fingerprint text not null,
  status text not null default 'unmatched',
  matched_transaction_id uuid,
  matched_journal_entry_id uuid,
  matched_by uuid references public.profiles (id) on delete set null,
  matched_at timestamptz,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text,
  unique (dealer_id, import_id, line_no),
  unique (dealer_id, id),
  constraint bank_statement_lines_import_fkey foreign key (dealer_id, import_id)
    references public.bank_statement_imports (dealer_id, id) on delete cascade,
  constraint bank_statement_lines_bank_fkey foreign key (dealer_id, bank_account_id)
    references public.bank_accounts (dealer_id, id) on delete cascade,
  constraint bank_statement_lines_tx_fkey foreign key (dealer_id, matched_transaction_id)
    references public.transactions (dealer_id, id) on delete set null,
  constraint bank_statement_lines_entry_fkey foreign key (dealer_id, matched_journal_entry_id)
    references public.journal_entries (dealer_id, id) on delete set null,
  constraint bank_statement_lines_line_no_check check (line_no > 0),
  constraint bank_statement_lines_amount_check check (
    debit_cents >= 0
    and credit_cents >= 0
    and ((debit_cents > 0 and credit_cents = 0) or (credit_cents > 0 and debit_cents = 0))
  ),
  constraint bank_statement_lines_status_check check (status in ('unmatched', 'matched', 'discarded', 'reversed')),
  constraint bank_statement_lines_match_check check (
    status <> 'matched'
    or (
      matched_by is not null
      and matched_at is not null
      and (matched_transaction_id is not null or matched_journal_entry_id is not null)
    )
  ),
  constraint bank_statement_lines_discard_check check (
    status <> 'discarded'
    or (reviewed_by is not null and reviewed_at is not null and char_length(btrim(coalesce(review_note, ''))) > 0)
  )
);

create index bank_statement_lines_dealer_status_idx
  on public.bank_statement_lines (dealer_id, bank_account_id, status, posted_on desc);

alter table public.bank_statement_imports enable row level security;
alter table public.bank_statement_lines enable row level security;

revoke all on public.bank_statement_imports, public.bank_statement_lines from public, anon, authenticated;
grant select on public.bank_statement_imports, public.bank_statement_lines to authenticated;
grant all on public.bank_statement_imports, public.bank_statement_lines to service_role;

create policy bank_statement_imports_select on public.bank_statement_imports
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());

create policy bank_statement_lines_select on public.bank_statement_lines
  for select to authenticated using (dealer_id = public.current_dealer_id() or public.is_superadmin());
