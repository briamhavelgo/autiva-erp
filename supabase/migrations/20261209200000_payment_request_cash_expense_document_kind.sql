-- Solicitud de pago · egreso manual: el movimiento ejecutado queda como documento bancario.
--
-- `execute_payment_request` creaba el movimiento de un egreso manual (`cash_expense`) siempre como
-- `document_kind = 'standard'`, aunque se pagara con cheque o transferencia. El pago de una cuenta
-- por pagar sí queda como `check` o `transfer` (trigger `mark_payment_bank_document`), de modo que un
-- egreso manual pagado con cheque no entraba al seguimiento de cheques (entrega, conciliación).
--
-- * La función inserta el movimiento con `document_kind = p_method` (`check` o `transfer`).
-- * El número de cheque sigue siendo único por cuenta bancaria (índice del registro de cheques).
-- * La política de aprobación no se bifurca: el guard `guard_bank_expense_payment_request` ya se
--   omite durante la ejecución con `autiva.payment_request_execution`.
-- * Se corrigen los egresos manuales ya pagados con una solicitud: pasan a `check` o `transfer`,
--   salvo que el número de cheque ya exista en esa cuenta (no se toca para no romper el índice).

create or replace function public.execute_payment_request(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_request_id uuid,
  p_method text,
  p_payment_date date default current_date,
  p_bank_account_id uuid default null,
  p_reference text default null,
  p_exchange_rate numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_req public.payment_requests%rowtype;
  v_bank public.bank_accounts%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_bank_id uuid;
  v_ref text := nullif(btrim(coalesce(p_reference, '')), '');
  v_date date := coalesce(p_payment_date, current_date);
  v_rate numeric(14, 6);
  v_payment_id uuid;
  v_advance_id uuid;
  v_tx_id uuid;
  v_post_account_id uuid;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may execute payment requests' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_method not in ('transfer', 'check') then
    raise exception 'Método de ejecución inválido; usa transferencia o cheque' using errcode = '22023';
  end if;
  if p_method = 'check' and v_ref is null then
    raise exception 'Indica el número de cheque en la referencia' using errcode = '22023';
  end if;

  select * into v_req
  from public.payment_requests r
  where r.id = p_request_id and r.dealer_id = p_dealer_id
  for update;

  if not found then
    raise exception 'La solicitud de pago no existe' using errcode = 'P0002';
  end if;
  if v_req.status <> 'approved' then
    raise exception 'La solicitud debe estar aprobada antes de ejecutarse' using errcode = '23514';
  end if;
  if v_req.decided_by is null or v_req.decided_by = v_req.requested_by then
    raise exception 'La aprobación de la solicitud no cumple con la segregación de funciones' using errcode = '42501';
  end if;

  v_bank_id := coalesce(p_bank_account_id, v_req.bank_account_id);
  select * into v_bank
  from public.bank_accounts b
  where b.id = v_bank_id and b.dealer_id = p_dealer_id
  for update;
  if not found or not v_bank.is_active then
    raise exception 'La cuenta bancaria no existe o está inactiva' using errcode = '23514';
  end if;
  if v_bank.currency <> v_req.currency then
    raise exception 'La moneda de la cuenta bancaria no coincide con la solicitud' using errcode = '23514';
  end if;

  v_rate := coalesce(p_exchange_rate, v_req.exchange_rate);
  if v_req.currency = 'USD' and (v_rate is null or v_rate <= 0) then
    raise exception 'Indica una tasa de cambio válida para ejecutar el pago en USD' using errcode = '22023';
  end if;

  perform set_config('autiva.payment_request_execution', 'true', true);

  if v_req.request_type = 'payable' then
    v_payment_id := gen_random_uuid();
    perform public.record_supplier_payable_payment(
      p_dealer_id,
      p_actor_id,
      v_payment_id,
      v_req.payable_id,
      v_req.amount,
      v_date,
      p_method,
      v_req.description,
      v_req.supplier_tax_document_id,
      case when v_req.supplier_tax_document_id is not null then 2::smallint else null end,
      case when v_req.supplier_tax_document_id is not null or v_req.currency = 'USD' then coalesce(v_rate, 1) else null end,
      v_req.itbis_retained,
      v_req.isr_retention_type,
      v_req.isr_retained,
      null,
      v_bank.id,
      v_ref
    );
    select pm.transaction_id into v_tx_id from public.payments pm where pm.id = v_payment_id;
  elsif v_req.request_type = 'advance' then
    v_advance_id := gen_random_uuid();
    perform public.record_supplier_advance(
      p_dealer_id,
      p_actor_id,
      v_advance_id,
      v_req.supplier_id,
      v_req.amount,
      v_date,
      p_method,
      v_req.description,
      case when v_req.currency = 'USD' then v_rate else null end,
      null,
      v_bank.id,
      v_ref
    );
    select sa.transaction_id into v_tx_id from public.supplier_advances sa where sa.id = v_advance_id;
  else
    insert into public.transactions (
      dealer_id, bank_account_id, type, document_kind, amount, currency, date,
      counterparty, concept_id, counterparty_account_id,
      document_number, reference, exchange_rate, origin_type, note, created_by
    ) values (
      p_dealer_id, v_bank.id, 'expense', p_method, v_req.amount, v_req.currency, v_date,
      v_req.beneficiary_name, v_req.concept_id,
      case when v_req.concept_id is null then v_req.counterparty_account_id else null end,
      case when p_method = 'check' then v_ref else null end,
      v_ref,
      case when v_req.currency = 'USD' then v_rate else null end,
      'manual',
      v_req.description,
      p_actor_id
    )
    returning id into v_tx_id;

    if v_req.concept_id is not null then
      select * into v_concept from public.transaction_concepts c where c.id = v_req.concept_id;
      v_post_account_id := v_concept.account_id;
    else
      v_post_account_id := v_req.counterparty_account_id;
    end if;

    if v_post_account_id is not null then
      perform public.post_manual_transaction(v_tx_id, v_post_account_id);
    end if;
  end if;

  update public.payment_requests
  set status = 'paid',
      bank_account_id = v_bank.id,
      payment_method = p_method,
      payment_reference = v_ref,
      payment_date = v_date,
      paid_by = p_actor_id,
      paid_at = now(),
      payment_id = v_payment_id,
      transaction_id = v_tx_id,
      supplier_advance_id = v_advance_id
  where id = v_req.id;

  perform set_config('autiva.payment_request_execution', '', true);

  return jsonb_build_object(
    'request_id', v_req.id,
    'payment_id', v_payment_id,
    'transaction_id', v_tx_id,
    'supplier_advance_id', v_advance_id
  );
end;
$function$;

revoke all on function public.execute_payment_request(uuid, uuid, uuid, text, date, uuid, text, numeric) from public, anon, authenticated, service_role;
grant execute on function public.execute_payment_request(uuid, uuid, uuid, text, date, uuid, text, numeric) to service_role;

-- Egresos manuales ya ejecutados con una solicitud.
update public.transactions t
set document_kind = r.payment_method
from public.payment_requests r
where r.transaction_id = t.id
  and r.dealer_id = t.dealer_id
  and r.request_type = 'cash_expense'
  and r.status = 'paid'
  and r.payment_method in ('check', 'transfer')
  and t.document_kind = 'standard'
  and t.type = 'expense'
  and t.bank_account_id is not null
  and t.cash_box_id is null
  and t.record_status = 'active'
  and (
    r.payment_method = 'transfer'
    or not exists (
      select 1
      from public.transactions o
      where o.id <> t.id
        and o.dealer_id = t.dealer_id
        and o.bank_account_id = t.bank_account_id
        and o.document_kind = 'check'
        and o.document_number = t.document_number
    )
    and not exists (
      select 1
      from public.payment_requests r2
      join public.transactions o2 on o2.id = r2.transaction_id
      where r2.request_type = 'cash_expense'
        and r2.status = 'paid'
        and r2.payment_method = 'check'
        and o2.id < t.id
        and o2.dealer_id = t.dealer_id
        and o2.bank_account_id = t.bank_account_id
        and o2.document_number = t.document_number
        and o2.record_status = 'active'
    )
  );
