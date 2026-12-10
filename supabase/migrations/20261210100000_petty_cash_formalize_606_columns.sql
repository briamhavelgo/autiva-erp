-- «Formalizar con 606» fallaba siempre con: column "supplier_tax_document_id" of relation
-- "supplier_tax_document_payments" does not exist. La rama supplier_606 insertaba en columnas
-- que no existen en esa tabla (supplier_tax_document_id y payment_date); las reales son
-- document_id y paid_at. Además publicaba un evento contable inexistente («supplier_payment») y,
-- de existir, habría duplicado el asiento. Ahora sigue el patrón de pago único con factura 606:
-- el asiento lo genera el evento fiscal de supplier_tax_document_payments (caja chica como cuenta
-- de caja), la fila de payments no encola el suyo y, si no se puede contabilizar, se revierte todo.

create or replace function public.formalize_petty_cash_disbursement(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_disbursement_id uuid,
  p_kind text,
  p_concept_id uuid default null,
  p_expense_account_id uuid default null,
  p_payable_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_disb public.petty_cash_disbursements%rowtype;
  v_cash_box public.cash_boxes%rowtype;
  v_concept public.transaction_concepts%rowtype;
  v_payable public.payables%rowtype;
  v_account_id uuid;
  v_entry_id uuid;
  v_payment_id uuid;
  v_tax_payment_id uuid;
  v_event_status text;
  v_event_error text;
  v_settled numeric(14, 2);
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may formalize petty cash' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  if p_kind not in ('minor_expense', 'supplier_606') then
    raise exception 'Tipo de formalización inválido' using errcode = '22023';
  end if;

  select * into v_disb
  from public.petty_cash_disbursements d
  where d.id = p_disbursement_id and d.dealer_id = p_dealer_id
  for update;

  if not found or v_disb.status <> 'pending_formalization' then
    raise exception 'El vale no está pendiente de formalización' using errcode = '23514';
  end if;
  if v_disb.net_amount <= 0 then
    raise exception 'El monto neto a formalizar debe ser mayor que cero' using errcode = '23514';
  end if;

  select * into v_cash_box
  from public.cash_boxes c
  where c.id = v_disb.cash_box_id and c.dealer_id = p_dealer_id;

  if v_cash_box.accounting_account_id is null then
    raise exception 'La caja chica no tiene cuenta contable configurada' using errcode = '23514';
  end if;

  if p_kind = 'minor_expense' then
    if p_concept_id is not null then
      select * into v_concept
      from public.transaction_concepts c
      where c.id = p_concept_id and c.dealer_id = p_dealer_id and c.is_active;
      if not found or v_concept.account_id is null then
        raise exception 'El concepto seleccionado no está activo o no tiene cuenta contable asignada' using errcode = '23514';
      end if;
      v_account_id := v_concept.account_id;
    elsif p_expense_account_id is not null then
      select a.id into v_account_id
      from public.accounting_accounts a
      where a.id = p_expense_account_id and a.dealer_id = p_dealer_id and a.is_active and a.is_postable;
      if v_account_id is null then
        raise exception 'La cuenta de gasto seleccionada no es válida' using errcode = '23514';
      end if;
    else
      raise exception 'Selecciona un concepto o una cuenta de gasto para formalizar' using errcode = '22023';
    end if;

    if not exists (
      select 1 from public.accounting_accounts a
      where a.id = v_account_id and a.dealer_id = p_dealer_id and a.type = 'expense'
    ) then
      raise exception 'La cuenta del gasto debe ser de tipo gasto. Elige otra cuenta o un concepto cuya cuenta sea de gasto' using errcode = '23514';
    end if;

    v_entry_id := public.post_petty_cash_journal_entry(
      p_dealer_id, p_actor_id, v_disb.disbursement_date,
      'petty_cash_disbursement', v_disb.id,
      'Formalización caja chica: ' || v_disb.description,
      v_disb.currency, v_account_id, v_cash_box.accounting_account_id, v_disb.net_amount
    );

    update public.petty_cash_disbursements
    set status = 'formalized',
        formalization_kind = 'minor_expense',
        concept_id = p_concept_id,
        expense_account_id = v_account_id,
        formalized_by = p_actor_id,
        formalized_at = now()
    where id = v_disb.id;

    return v_entry_id;
  end if;

  -- Ruta 606: liquida la CxP de la factura sin duplicar el asiento de gasto.
  select * into v_payable
  from public.payables p
  where p.id = p_payable_id and p.dealer_id = p_dealer_id
  for update;

  if not found or v_payable.status <> 'open' or v_payable.supplier_tax_document_id is null then
    raise exception 'La cuenta por pagar 606 no existe o no está abierta' using errcode = '23514';
  end if;
  if v_disb.currency <> 'DOP' then
    raise exception 'La formalización con 606 desde caja chica solo admite DOP; no hay tasa de cambio configurada' using errcode = '23514';
  end if;
  if v_payable.currency <> v_disb.currency then
    raise exception 'La moneda de la factura 606 no coincide con la caja chica' using errcode = '23514';
  end if;

  select coalesce(sum(p.amount), 0) into v_settled
  from public.payments p
  where p.payable_id = v_payable.id and p.record_status = 'active';

  if (v_payable.amount - v_settled) < v_disb.net_amount then
    raise exception 'El monto neto del vale supera el saldo pendiente de la factura 606' using errcode = '23514';
  end if;

  -- Un pago con factura 606 deja un solo asiento: lo genera el evento fiscal de
  -- supplier_tax_document_payments (el único que conoce las retenciones). La fila de payments no
  -- encola el suyo gracias a esta variable de transacción (mismo patrón que
  -- record_supplier_payable_payment).
  v_payment_id := gen_random_uuid();
  perform set_config('autiva.supplier_payment_single_entry', v_payment_id::text, true);

  insert into public.payments (
    id, dealer_id, payable_id, amount, currency, method, date,
    cash_box_id, transaction_id, note, created_by
  ) values (
    v_payment_id, p_dealer_id, v_payable.id, v_disb.net_amount, v_disb.currency, 'cash', v_disb.disbursement_date,
    v_disb.cash_box_id, v_disb.transaction_id, 'Pago caja chica: ' || v_disb.description, p_actor_id
  );

  insert into public.supplier_tax_document_payments (
    dealer_id, document_id, payment_id, paid_at, payment_form, amount_paid, created_by
  ) values (
    p_dealer_id, v_payable.supplier_tax_document_id, v_payment_id, v_disb.disbursement_date, 1, v_disb.net_amount, p_actor_id
  ) returning id into v_tax_payment_id;

  if (v_settled + v_disb.net_amount) >= v_payable.amount - 0.005 then
    update public.payables
    set status = 'paid', paid_at = v_disb.disbursement_date::timestamptz
    where id = v_payable.id;
  end if;

  -- El disparador contabiliza en la misma transacción pero no propaga el error: si el evento no
  -- quedó procesado (regla o período faltante), se revierte todo con su mensaje.
  select o.status, o.last_error, o.processed_entry_id
  into v_event_status, v_event_error, v_entry_id
  from public.accounting_event_outbox o
  where o.dealer_id = p_dealer_id
    and o.event_type = 'supplier_payment_withholding'
    and o.source_type = 'supplier_tax_payment'
    and o.source_id = v_tax_payment_id;

  if v_entry_id is null then
    raise exception 'No se pudo contabilizar el pago de la factura 606: %',
      coalesce(v_event_error, 'el evento contable no se procesó') using errcode = '23514';
  end if;

  update public.petty_cash_disbursements
  set status = 'formalized',
      formalization_kind = 'supplier_606',
      payable_id = v_payable.id,
      supplier_tax_document_id = v_payable.supplier_tax_document_id,
      formalized_by = p_actor_id,
      formalized_at = now()
  where id = v_disb.id;

  return v_entry_id;
end;
$function$;

revoke all on function public.formalize_petty_cash_disbursement(uuid, uuid, uuid, text, uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.formalize_petty_cash_disbursement(uuid, uuid, uuid, text, uuid, uuid, uuid) to service_role;
