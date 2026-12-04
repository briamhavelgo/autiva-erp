-- Saldo inicial de las cuentas bancarias que ya existían.
--
-- La migración 20261202150100 agregó `bank_accounts.opening_balance_cents` con valor 0 y no
-- calculó la apertura de las cuentas existentes. Para toda cuenta cuyo saldo no era la suma
-- de sus movimientos (por ejemplo, porque se capturó a mano), el estado de cuenta, el archivo
-- mensual y la conciliación arrancaban en 0 y no cuadraban con Finanzas → Bancos.
--
-- Aquí la apertura de cada cuenta descuadrada pasa a ser `saldo - suma de movimientos activos`,
-- con el mismo signo que usa `apply_transaction_balance` (ingreso suma, los demás restan).
-- El saldo de la cuenta no cambia: el disparador de recálculo lo deja igual, porque
-- apertura + movimientos = saldo. Las cuentas que ya cuadran no se tocan.

create or replace function public.backfill_bank_opening_balances()
returns integer
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer;
begin
  with computed as (
    select
      b.id,
      b.dealer_id,
      round((b.balance - coalesce((
        select sum(case when t.type = 'income' then t.amount else -t.amount end)
        from public.transactions t
        where t.dealer_id = b.dealer_id
          and t.bank_account_id = b.id
          and t.record_status = 'active'
      ), 0)) * 100)::bigint as opening_cents
    from public.bank_accounts b
  )
  update public.bank_accounts b
  set opening_balance_cents = computed.opening_cents
  from computed
  where b.id = computed.id
    and b.dealer_id = computed.dealer_id
    and b.opening_balance_cents is distinct from computed.opening_cents;

  get diagnostics v_count = row_count;
  return v_count;
end;
$function$;

revoke all on function public.backfill_bank_opening_balances() from public, anon, authenticated;

select public.backfill_bank_opening_balances();
