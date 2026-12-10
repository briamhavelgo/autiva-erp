-- Editar y cancelar una cuenta por pagar manual que no tiene pagos.
--
-- Hasta ahora una cuenta por pagar no se podía corregir ni dejar sin efecto desde la aplicación:
-- había que dejarla abierta o tocar la base. Las cuentas manuales no generan asiento, así que
-- editarlas o cancelarlas no mueve la contabilidad. Las que nacen de una factura de gasto (606)
-- tienen asiento y se cancelan solas al anular la factura; esas NO se editan ni se cancelan aquí.
--
--   1. `update_payable`: cambia descripción, monto, moneda, vencimiento y proveedor.
--   2. `cancel_payable`: la deja en `cancelled`.
--   3. Un disparador impide cambiar monto o moneda de una cuenta con pagos activos, de una cuenta
--      ligada a una factura o de una cuenta que ya no está abierta, venga de donde venga el UPDATE.
--
-- Ambas funciones bloquean la fila de la cuenta (`for update`), igual que registrar o anular un pago,
-- así que no se puede editar mientras se cobra.

-- ---------------------------------------------------------------------------
-- 1. Guardia: monto y moneda no cambian cuando ya hay compromisos sobre la cuenta
-- ---------------------------------------------------------------------------
create or replace function public.payables_guard_amount_changes()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.amount is not distinct from old.amount and new.currency is not distinct from old.currency then
    return new;
  end if;
  if old.supplier_tax_document_id is not null then
    raise exception 'A payable created from a supplier invoice cannot change its amount or currency'
      using errcode = '23514';
  end if;
  if old.status <> 'open' then
    raise exception 'Only an open payable can change its amount or currency' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.payments p
    where p.payable_id = old.id and p.dealer_id = old.dealer_id and p.record_status = 'active'
  ) then
    raise exception 'A payable with active payments cannot change its amount or currency'
      using errcode = '23514';
  end if;
  return new;
end;
$function$;

revoke all on function public.payables_guard_amount_changes() from public, anon, authenticated;

drop trigger if exists payables_guard_amount_changes on public.payables;
create trigger payables_guard_amount_changes
before update of amount, currency on public.payables
for each row execute function public.payables_guard_amount_changes();

-- ---------------------------------------------------------------------------
-- 2. Editar una cuenta por pagar manual sin pagos
-- ---------------------------------------------------------------------------
create or replace function public.update_payable(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payable_id uuid,
  p_description text,
  p_amount numeric,
  p_currency public.currency,
  p_due_date date,
  p_supplier_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payable public.payables%rowtype;
  v_actor_dealer uuid;
  v_actor_role text;
  v_actor_active boolean;
  v_supplier_foreign boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may edit payables' using errcode = '42501';
  end if;

  select p.dealer_id, p.role::text, p.is_active
  into v_actor_dealer, v_actor_role, v_actor_active
  from public.profiles p where p.id = p_actor_id;
  if v_actor_dealer is distinct from p_dealer_id or v_actor_active is distinct from true
    or v_actor_role not in ('owner', 'admin', 'manager', 'finance')
  then
    raise exception 'Actor cannot edit payables for this dealer' using errcode = '42501';
  end if;

  if p_description is null or length(btrim(p_description)) = 0 then
    raise exception 'A payable description is required' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'The payable amount must be greater than zero' using errcode = '22023';
  end if;

  select * into v_payable from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Payable is not available for this dealer' using errcode = 'P0002';
  end if;
  if v_payable.supplier_tax_document_id is not null then
    raise exception 'A payable created from a supplier invoice is managed from the invoice' using errcode = '23514';
  end if;
  if v_payable.status <> 'open' then
    raise exception 'Only an open payable can be edited' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.payments p
    where p.payable_id = p_payable_id and p.dealer_id = p_dealer_id and p.record_status = 'active'
  ) then
    raise exception 'A payable with active payments cannot be edited' using errcode = '23514';
  end if;

  if p_supplier_id is not null then
    select s.is_foreign into v_supplier_foreign from public.suppliers s
    where s.id = p_supplier_id and s.dealer_id = p_dealer_id;
    if not found then
      raise exception 'Supplier does not belong to this dealer' using errcode = '23503';
    end if;
  end if;
  if v_payable.is_609_reportable and coalesce(v_supplier_foreign, false) is not true then
    raise exception 'A payable reported in the 609 needs a non-resident supplier' using errcode = '23514';
  end if;

  update public.payables
  set description = btrim(p_description),
      amount = round(p_amount, 2),
      currency = p_currency,
      due_date = p_due_date,
      supplier_id = p_supplier_id
  where id = p_payable_id and dealer_id = p_dealer_id;
end;
$function$;

revoke all on function public.update_payable(uuid, uuid, uuid, text, numeric, public.currency, date, uuid) from public, anon, authenticated;
grant execute on function public.update_payable(uuid, uuid, uuid, text, numeric, public.currency, date, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 3. Cancelar una cuenta por pagar manual sin pagos
-- ---------------------------------------------------------------------------
create or replace function public.cancel_payable(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_payable_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_payable public.payables%rowtype;
  v_actor_dealer uuid;
  v_actor_role text;
  v_actor_active boolean;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may cancel payables' using errcode = '42501';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 5 then
    raise exception 'A void reason of at least five characters is required' using errcode = '22023';
  end if;

  select p.dealer_id, p.role::text, p.is_active
  into v_actor_dealer, v_actor_role, v_actor_active
  from public.profiles p where p.id = p_actor_id;
  if v_actor_dealer is distinct from p_dealer_id or v_actor_active is distinct from true
    or v_actor_role not in ('owner', 'admin', 'manager', 'finance')
  then
    raise exception 'Actor cannot cancel payables for this dealer' using errcode = '42501';
  end if;

  select * into v_payable from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Payable is not available for this dealer' using errcode = 'P0002';
  end if;
  if v_payable.supplier_tax_document_id is not null then
    raise exception 'A payable created from a supplier invoice is cancelled by voiding the invoice' using errcode = '23514';
  end if;
  if v_payable.status <> 'open' then
    raise exception 'Only an open payable can be cancelled' using errcode = '23514';
  end if;
  if exists (
    select 1 from public.payments p
    where p.payable_id = p_payable_id and p.dealer_id = p_dealer_id and p.record_status = 'active'
  ) then
    raise exception 'A payable with active payments cannot be cancelled' using errcode = '23514';
  end if;

  update public.payables set status = 'cancelled'
  where id = p_payable_id and dealer_id = p_dealer_id;
end;
$function$;

revoke all on function public.cancel_payable(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.cancel_payable(uuid, uuid, uuid, text) to service_role;
