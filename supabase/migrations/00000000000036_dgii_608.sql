-- =====================================================================
-- 36_dgii_608.sql — Anulación de facturas (NCF) y expediente del 608.
-- El formato 608 reporta NCF anulados: ncf | fecha comprobante | tipo
-- de anulación (01..10). Los comprobantes electrónicos se anulan por el
-- servicio de anulación e-CF, no por este formato ni por este flujo.
-- =====================================================================

alter table public.invoices
  add column cancelled_at timestamptz,
  add column cancelled_by uuid references public.profiles on delete set null,
  add column cancellation_type smallint,
  add column cancellation_notes text;

alter table public.invoices
  add constraint invoices_cancellation_check check (
    (status <> 'cancelled' and cancelled_at is null and cancelled_by is null and cancellation_type is null and cancellation_notes is null)
    or (status = 'cancelled' and cancelled_at is not null and cancellation_type between 1 and 10)
  );

create index invoices_dealer_cancelled_idx
  on public.invoices (dealer_id, cancelled_at)
  where status = 'cancelled';

-- ---------------------------------------------------------------------
-- Anulación atómica: factura + CxC + orden + vehículo.
-- Bloquea si la venta tiene cobros registrados o si el NCF es e-CF.
-- ---------------------------------------------------------------------
create or replace function public.cancel_invoice_transaction(
  p_dealer_id uuid,
  p_invoice_id uuid,
  p_actor uuid,
  p_cancellation_type smallint,
  p_notes text
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice record;
  v_cobros integer;
  v_vehicle_id uuid;
begin
  if p_cancellation_type is null or p_cancellation_type not between 1 and 10 then
    raise exception 'Tipo de anulación inválido' using errcode = 'check_violation';
  end if;

  select id, ncf, order_id, status into v_invoice
  from public.invoices
  where id = p_invoice_id and dealer_id = p_dealer_id
  for update;
  if not found then
    raise exception 'Factura no encontrada' using errcode = 'no_data_found';
  end if;
  if v_invoice.status = 'cancelled' then
    raise exception 'La factura ya está anulada' using errcode = 'check_violation';
  end if;
  if left(v_invoice.ncf, 1) = 'E' then
    raise exception 'Los comprobantes electrónicos (e-CF) se anulan con el servicio de anulación de la DGII; usa vía soporte e-CF'
      using errcode = 'check_violation';
  end if;

  select count(*) into v_cobros
  from public.amortizations a
  join public.receivables r on r.id = a.receivable_id
  where r.dealer_id = p_dealer_id
    and r.sale_order_id = v_invoice.order_id
    and (a.paid_amount > 0 or a.status = 'paid');
  if coalesce(v_cobros, 0) > 0 then
    raise exception 'La venta tiene cobros registrados; emite una nota de crédito en vez de anular' using errcode = 'check_violation';
  end if;

  update public.invoices
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = p_actor,
      cancellation_type = p_cancellation_type,
      cancellation_notes = nullif(btrim(coalesce(p_notes, '')), '')
  where id = p_invoice_id;

  if v_invoice.order_id is not null then
    select vehicle_id into v_vehicle_id
    from public.sale_orders
    where id = v_invoice.order_id and dealer_id = p_dealer_id;

    update public.receivables
    set status = 'cancelled'
    where dealer_id = p_dealer_id and sale_order_id = v_invoice.order_id and status <> 'cancelled';

    update public.sale_orders
    set status = 'cancelled'
    where id = v_invoice.order_id and dealer_id = p_dealer_id and status <> 'cancelled';

    if v_vehicle_id is not null then
      update public.vehicles
      set status = 'available'
      where id = v_vehicle_id and dealer_id = p_dealer_id and status = 'sold';
    end if;
  end if;

  return v_invoice.ncf;
end;
$$;

revoke all on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text) from public, anon, authenticated;
grant execute on function public.cancel_invoice_transaction(uuid, uuid, uuid, smallint, text) to service_role;

-- ---------------------------------------------------------------------
-- Expediente del TXT 608 (espejo de los expedientes 606/607).
-- ---------------------------------------------------------------------
create table public.sales_tax_608_reports (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  period text not null check (period ~ '^\d{4}(0[1-9]|1[0-2])$'),
  format_version text not null,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  record_count integer not null check (record_count between 1 and 4999),
  file_path text not null,
  generated_by uuid references public.profiles on delete set null,
  generated_at timestamptz not null default now(),
  prevalidation_status text not null default 'pending'
    check (prevalidation_status in ('pending', 'passed', 'failed')),
  prevalidation_notes text,
  prevalidated_at timestamptz,
  prevalidated_by uuid references public.profiles on delete set null,
  submission_status text not null default 'not_submitted'
    check (submission_status in ('not_submitted', 'submitted', 'rejected')),
  ofv_reference text,
  submission_notes text,
  submitted_at timestamptz,
  submitted_by uuid references public.profiles on delete set null,
  receipt_file_path text,
  updated_at timestamptz not null default now(),
  unique (id, dealer_id),
  check (file_path = dealer_id::text || '/608/' || id::text || '.txt'),
  check (receipt_file_path is null
    or (
      receipt_file_path like dealer_id::text || '/608/' || id::text || '/receipt-%'
      and lower(split_part(receipt_file_path, '.', -1)) in ('pdf', 'jpg', 'jpeg', 'png')
    )),
  check (
    (prevalidation_status = 'pending' and prevalidated_at is null and prevalidated_by is null)
    or (prevalidation_status <> 'pending' and prevalidated_at is not null and prevalidated_by is not null)
  ),
  check (
    (submission_status = 'not_submitted' and submitted_at is null and submitted_by is null)
    or (submission_status <> 'not_submitted' and submitted_at is not null and submitted_by is not null)
  )
);

create index sales_tax_608_reports_dealer_period_idx
  on public.sales_tax_608_reports (dealer_id, period, generated_at desc);

create trigger sales_tax_608_reports_updated before update on public.sales_tax_608_reports
  for each row execute function public.set_updated_at();

comment on table public.sales_tax_608_reports is 'Archived DGII 608 (voided NCF) TXT files with hash and manual OFV presentation tracking.';

alter table public.sales_tax_608_reports enable row level security;

revoke all on public.sales_tax_608_reports from anon, authenticated;
grant select on public.sales_tax_608_reports to authenticated;
grant all on public.sales_tax_608_reports to service_role;

create policy sales_tax_608_reports_select on public.sales_tax_608_reports
  for select to authenticated
  using ((dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))) or (select public.is_superadmin()));
