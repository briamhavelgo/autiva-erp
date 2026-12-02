alter table public.bank_accounts
  add column opening_balance_cents bigint not null default 0;

create or replace function public.recalculate_bank_account_balance_from_opening()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.bank_accounts b
  set balance = new.opening_balance_cents / 100.0 + coalesce((
    select sum(case when t.type = 'income' then t.amount else -t.amount end)
    from public.transactions t
    where t.dealer_id = new.dealer_id
      and t.bank_account_id = new.id
      and t.record_status = 'active'
  ), 0)
  where b.id = new.id and b.dealer_id = new.dealer_id;

  return null;
end;
$$;

create trigger bank_accounts_recalculate_balance_from_opening
after update of opening_balance_cents on public.bank_accounts
for each row execute function public.recalculate_bank_account_balance_from_opening();

revoke all on function public.recalculate_bank_account_balance_from_opening() from public, anon, authenticated;

drop policy bank_statement_imports_select on public.bank_statement_imports;
create policy bank_statement_imports_select on public.bank_statement_imports
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])))
    or (select public.is_superadmin())
  );

drop policy bank_statement_lines_select on public.bank_statement_lines;
create policy bank_statement_lines_select on public.bank_statement_lines
  for select to authenticated
  using (
    (dealer_id = (select public.current_dealer_id())
      and (select public.has_role(array['owner', 'admin', 'manager', 'finance', 'viewer'])))
    or (select public.is_superadmin())
  );
