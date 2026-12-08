-- Cheques y transferencias bancarias sobre `transactions` (misma base que cargos y créditos bancarios).
--
-- * `document_kind` admite `check` y `transfer`: solo egresos de una cuenta bancaria.
-- * El número de cheque es único por cuenta bancaria y NO se libera al anular: el cheque anulado
--   conserva su fila y su número.
-- * `delivered_at/by`: marca de «Entregado» (solo cheques). El estado «Conciliado» se deduce de la
--   conciliación bancaria y «Anulado» de `record_status`; no se duplican en una columna.
-- * `beneficiary_bank/account`: datos de la transferencia.
-- * Los pagos a proveedor hechos con cheque o transferencia desde un banco quedan marcados, sin
--   generar un segundo asiento (el asiento lo sigue generando el pago).

-- Conciliar los números en la cuenta bancaria antes de reintentar esta migración.
do $preflight$
begin
  if exists (
    with candidates as (
      select
        t.id,
        t.dealer_id,
        t.bank_account_id,
        p.method as kind,
        nullif(btrim(p.reference), '') as reference
      from public.transactions t
      join public.payments p on p.transaction_id = t.id
      where t.document_kind = 'standard'
        and t.type = 'expense'
        and t.bank_account_id is not null
        and t.cash_box_id is null
        and p.payable_id is not null
        and p.method in ('check', 'transfer')
    ),
    resulting_checks as (
      select t.id, t.dealer_id, t.bank_account_id, t.document_number
      from public.transactions t
      where t.document_kind = 'check'
        and t.document_number is not null
      union all
      select c.id, c.dealer_id, c.bank_account_id,
        coalesce(t.document_number, c.reference)
      from candidates c
      join public.transactions t on t.id = c.id
      where c.kind = 'check'
    )
    select 1
    from resulting_checks
    where document_number is not null
    group by dealer_id, bank_account_id, document_number
    having count(distinct id) > 1
  ) then
    raise exception 'Bank check number conflicts detected; reconcile duplicate numbers per bank account before retrying this migration'
      using errcode = '23505';
  end if;
end;
$preflight$;

alter table public.transactions
  add column if not exists beneficiary_bank text,
  add column if not exists beneficiary_account text,
  add column if not exists delivered_at timestamptz,
  add column if not exists delivered_by uuid references public.profiles (id) on delete set null;

alter table public.transactions
  drop constraint if exists transactions_document_kind_check;
alter table public.transactions
  add constraint transactions_document_kind_check
  check (document_kind in ('standard', 'bank_charge', 'bank_credit', 'check', 'transfer'));

alter table public.transactions
  drop constraint if exists transactions_bank_document_kind_check;
alter table public.transactions
  add constraint transactions_bank_document_kind_check check (
    document_kind = 'standard'
    or (
      bank_account_id is not null
      and cash_box_id is null
      and (
        (document_kind = 'bank_charge' and type = 'expense')
        or (document_kind = 'bank_credit' and type = 'income')
        or (document_kind in ('check', 'transfer') and type = 'expense')
      )
    )
  );

alter table public.transactions
  drop constraint if exists transactions_bank_document_details_check;
alter table public.transactions
  add constraint transactions_bank_document_details_check check (
    (document_kind = 'check' or (delivered_at is null and delivered_by is null))
    and (document_kind = 'transfer' or (beneficiary_bank is null and beneficiary_account is null))
    and (document_number is null or char_length(btrim(document_number)) between 1 and 100)
  );

-- Pagos a proveedor ya registrados con cheque o transferencia desde un banco: se marcan como
-- documento; los números explícitos existentes se conservan.
with candidates as (
  select
    t.id,
    p.method as kind,
    nullif(btrim(p.reference), '') as reference
  from public.transactions t
  join public.payments p on p.transaction_id = t.id
  where t.document_kind = 'standard'
    and t.type = 'expense'
    and t.bank_account_id is not null
    and t.cash_box_id is null
    and p.payable_id is not null
    and p.method in ('check', 'transfer')
)
update public.transactions t
set document_kind = c.kind,
    document_number = case
      when c.kind = 'check' then coalesce(t.document_number, c.reference)
      else t.document_number
    end
from candidates c
where t.id = c.id;

create unique index if not exists transactions_bank_check_number_unique
  on public.transactions (dealer_id, bank_account_id, document_number)
  where document_kind = 'check' and document_number is not null;

create index if not exists transactions_bank_documents_idx
  on public.transactions (dealer_id, bank_account_id, date desc)
  where document_kind in ('check', 'transfer');

-- Un pago a proveedor con cheque o transferencia desde un banco deja su movimiento marcado como
-- documento. El movimiento ya existe cuando el pago recibe `transaction_id`.
create or replace function public.mark_payment_bank_document()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if new.transaction_id is null
     or new.payable_id is null
     or new.method not in ('check', 'transfer')
     or new.bank_account_id is null then
    return new;
  end if;

  update public.transactions t
  set document_kind = new.method,
      document_number = case
        when new.method = 'check' then nullif(btrim(coalesce(new.reference, '')), '')
        else t.document_number
      end
  where t.id = new.transaction_id
    and t.dealer_id = new.dealer_id
    and t.document_kind = 'standard'
    and t.type = 'expense'
    and t.bank_account_id is not null
    and t.cash_box_id is null;
  return new;
end;
$function$;

revoke all on function public.mark_payment_bank_document() from public, anon, authenticated, service_role;

drop trigger if exists payments_mark_bank_document on public.payments;
create trigger payments_mark_bank_document
  after insert or update of transaction_id on public.payments
  for each row execute function public.mark_payment_bank_document();

-- Entregar un cheque: marca de entrega, una sola vez y solo sobre cheques activos.
create or replace function public.deliver_bank_check(
  p_dealer_id uuid,
  p_actor_id uuid,
  p_transaction_id uuid
)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_transaction public.transactions%rowtype;
  v_delivered_at timestamptz;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the server finance flow may deliver checks' using errcode = '42501';
  end if;
  perform public.assert_finance_actor(p_dealer_id, p_actor_id);

  select * into v_transaction
  from public.transactions t
  where t.id = p_transaction_id and t.dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'El cheque no existe para este concesionario' using errcode = 'P0002';
  end if;
  if v_transaction.document_kind <> 'check' then
    raise exception 'El movimiento no es un cheque' using errcode = '23514';
  end if;
  if v_transaction.record_status <> 'active' then
    raise exception 'Un cheque anulado no se puede entregar' using errcode = '23514';
  end if;
  if v_transaction.delivered_at is not null then
    raise exception 'El cheque ya fue entregado' using errcode = '23514';
  end if;

  update public.transactions
  set delivered_at = now(), delivered_by = p_actor_id
  where id = p_transaction_id
  returning delivered_at into v_delivered_at;
  return v_delivered_at;
end;
$function$;

revoke all on function public.deliver_bank_check(uuid, uuid, uuid) from public, anon, authenticated, service_role;
grant execute on function public.deliver_bank_check(uuid, uuid, uuid) to service_role;
