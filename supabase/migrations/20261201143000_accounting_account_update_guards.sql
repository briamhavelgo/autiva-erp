create or replace function public.guard_accounting_account_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (new.code is distinct from old.code or new.type is distinct from old.type)
    and exists (
      select 1
      from public.journal_lines line
      where line.dealer_id = old.dealer_id
        and line.account_id = old.id
    )
  then
    raise exception 'No se puede cambiar el código o tipo de una cuenta con movimientos.'
      using errcode = '23514';
  end if;

  if old.is_active and not new.is_active
    and exists (
      select 1
      from public.accounting_posting_rules rule
      where rule.dealer_id = old.dealer_id
        and rule.account_id = old.id
    )
  then
    raise exception 'No se puede desactivar una cuenta usada por una regla de contabilización activa.'
      using errcode = '23514';
  end if;

  return new;
end;
$function$;

create trigger accounting_accounts_update_guards
before update of code, type, is_active on public.accounting_accounts
for each row execute function public.guard_accounting_account_updates();

revoke all on function public.guard_accounting_account_updates() from public, anon, authenticated;
