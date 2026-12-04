-- No se puede desactivar una cuenta contable que sigue en uso.
--
-- Antes solo se bloqueaba si una regla de contabilización la usaba. Se podía desactivar
-- una cuenta con saldo, o la cuenta contable de un banco o de una caja, y desde entonces
-- los movimientos de Finanzas con esa cuenta quedaban guardados pero sin asiento
-- («El movimiento usa una cuenta contable inactiva o no imputable»).
--
-- Ahora, además de las reglas, se rechaza si la cuenta:
--   * es la cuenta contable de un banco o de una caja, o la cuenta de ajuste de una caja;
--   * tiene saldo distinto de cero en asientos publicados (en moneda base).
-- Los asientos en borrador no cuentan. Los asientos revertidos se compensan con su reverso.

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

  if old.is_active and not new.is_active then
    if exists (
      select 1
      from public.accounting_posting_rules rule
      where rule.dealer_id = old.dealer_id
        and rule.account_id = old.id
    ) then
      raise exception 'No se puede desactivar una cuenta usada por una regla de contabilización activa.'
        using errcode = '23514';
    end if;

    if exists (
      select 1
      from public.bank_accounts bank
      where bank.dealer_id = old.dealer_id
        and bank.accounting_account_id = old.id
    ) or exists (
      select 1
      from public.cash_boxes box
      where box.dealer_id = old.dealer_id
        and (box.accounting_account_id = old.id or box.adjustment_account_id = old.id)
    ) then
      raise exception 'No se puede desactivar una cuenta contable ligada a un banco o a una caja.'
        using errcode = '23514';
    end if;

    if coalesce((
      select sum(line.base_debit - line.base_credit)
      from public.journal_lines line
      join public.journal_entries entry
        on entry.dealer_id = line.dealer_id
       and entry.id = line.entry_id
      where line.dealer_id = old.dealer_id
        and line.account_id = old.id
        and entry.status <> 'draft'
    ), 0) <> 0 then
      raise exception 'No se puede desactivar una cuenta con saldo distinto de cero.'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$function$;

revoke all on function public.guard_accounting_account_updates() from public, anon, authenticated;
