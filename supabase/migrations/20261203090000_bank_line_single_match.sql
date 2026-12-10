-- Un movimiento de banco solo puede conciliarse con una línea del extracto.
-- Antes nada lo impedía: dos líneas distintas podían quedar conciliadas con el
-- mismo movimiento y el total conciliado se contaba dos veces.
--
-- Se usa un disparador y no un índice único para no fallar si ya existiera algún
-- duplicado: solo se bloquean las conciliaciones nuevas.

create or replace function public.guard_bank_line_single_match()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status <> 'matched' or new.matched_transaction_id is null then
    return new;
  end if;

  -- Serializa conciliaciones simultáneas del mismo movimiento.
  perform 1
  from public.transactions
  where dealer_id = new.dealer_id
    and id = new.matched_transaction_id
  for update;

  if exists (
    select 1
    from public.bank_statement_lines
    where dealer_id = new.dealer_id
      and matched_transaction_id = new.matched_transaction_id
      and status = 'matched'
      and id <> new.id
  ) then
    raise exception 'The transaction is already matched with another statement line'
      using errcode = '23505';
  end if;

  return new;
end;
$$;

revoke all on function public.guard_bank_line_single_match() from public, anon, authenticated;

drop trigger if exists bank_statement_lines_single_match on public.bank_statement_lines;
create trigger bank_statement_lines_single_match
  before insert or update of status, matched_transaction_id on public.bank_statement_lines
  for each row execute function public.guard_bank_line_single_match();
