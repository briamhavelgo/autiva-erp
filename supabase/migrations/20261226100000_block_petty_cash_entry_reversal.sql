-- Los asientos de caja chica (vale o reposición) no se reversan a mano desde el libro diario:
-- el reverso manual dejaría el vale formalizado y el saldo de la caja sin cambiar. El bloqueo
-- ya existía en la Server Action (reverseJournalEntryAction); aquí se cierra también en la RPC
-- para que un usuario autenticado con rol contable no pueda llamarla directamente.
-- Mismo cuerpo de 20261214171824_caja_chica_guardas_finanzas.sql con el guard nuevo.
create or replace function public.reverse_journal_entry(
  p_entry_id uuid,
  p_date date,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_dealer_id uuid;
  v_original public.journal_entries%rowtype;
  v_reversal_id uuid;
begin
  select dealer_id into v_dealer_id from public.journal_entries where id = p_entry_id;
  if not found then raise exception 'Asiento no encontrado.' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_dealer_id::text || ':posting', 0)
  );
  select * into v_original from public.journal_entries where id = p_entry_id for update;
  if not found or v_original.dealer_id is distinct from v_dealer_id then
    raise exception 'Asiento no encontrado o concesionario modificado.' using errcode = '22023';
  end if;
  if auth.role() <> 'service_role' and (
    not public.has_role(array['owner', 'admin', 'manager', 'finance'])
    or v_original.dealer_id is distinct from public.current_dealer_id()
  ) then
    raise exception 'No tienes permisos para reversar este asiento.' using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type in ('manual_transaction', 'transaction_transfer')
  then
    raise exception 'El asiento de un movimiento de Finanzas solo se reversa al anular su movimiento.'
      using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type in ('petty_cash_disbursement', 'petty_cash_replenishment')
  then
    raise exception 'Los asientos de caja chica no se reversan desde el libro diario.'
      using errcode = '42501';
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
    and v_original.source_type = 'supplier_tax_payment'
    and exists (
      select 1
      from public.supplier_tax_document_payments fiscal
      join public.payments payment
        on payment.id = fiscal.payment_id and payment.dealer_id = fiscal.dealer_id
      join public.transactions transaction_row
        on transaction_row.id = payment.transaction_id and transaction_row.dealer_id = payment.dealer_id
      join public.petty_cash_boxes petty
        on petty.cash_box_id = transaction_row.cash_box_id and petty.dealer_id = transaction_row.dealer_id
      join public.petty_cash_disbursements disbursement
        on disbursement.payable_id = payment.payable_id
       and disbursement.dealer_id = petty.dealer_id
      join public.payables payable
        on payable.id = disbursement.payable_id and payable.dealer_id = disbursement.dealer_id
       and payable.supplier_tax_document_id = fiscal.document_id
      where fiscal.id = v_original.source_id
        and fiscal.dealer_id = v_original.dealer_id
    )
  then
    raise exception 'Este pago 606 se anula desde la operacion de pago al proveedor.'
      using errcode = '23514';
  end if;
  if v_original.status <> 'posted' then
    raise exception 'Solo un asiento contabilizado y no reversado se puede reversar.' using errcode = '23514';
  end if;
  if p_date is null or coalesce(btrim(p_reason), '') = '' then
    raise exception 'La fecha y el motivo del reverso son obligatorios.' using errcode = '22023';
  end if;

  insert into public.journal_entries (
    dealer_id, entry_date, description, reason, source_type, source_id,
    reversal_of, created_by, sale_order_id, invoice_id, vehicle_id, customer_id
  ) values (
    v_dealer_id, p_date, 'Reverso: ' || v_original.description,
    nullif(btrim(p_reason), ''), v_original.source_type, v_original.source_id,
    p_entry_id, auth.uid(), v_original.sale_order_id, v_original.invoice_id,
    v_original.vehicle_id, v_original.customer_id
  ) returning id into v_reversal_id;

  insert into public.journal_lines (
    dealer_id, entry_id, account_id, debit, credit, currency,
    base_debit, base_credit, exchange_rate, memo
  )
  select dealer_id, v_reversal_id, account_id, credit, debit, currency,
    base_credit, base_debit, exchange_rate, memo
  from public.journal_lines
  where entry_id = p_entry_id and dealer_id = v_dealer_id;

  update public.journal_entries
  set status = 'posted', posted_at = now(), posted_by = auth.uid()
  where id = v_reversal_id and dealer_id = v_dealer_id;
  update public.journal_entries
  set status = 'reversed'
  where id = p_entry_id and dealer_id = v_dealer_id;
  return v_reversal_id;
end;
$function$;
revoke all on function public.reverse_journal_entry(uuid, date, text) from public, anon;
grant execute on function public.reverse_journal_entry(uuid, date, text) to authenticated, service_role;
