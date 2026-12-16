-- Panel de cumplimiento: registro del Reporte de Transacciones en Efectivo (RTE).
-- Base normativa: Norma General DGII 02-2018, art. 34 (el RTE se hace por cada acto u operación desde
-- US$15,000), art. 13 f (el oficial de cumplimiento lo elabora y lo remite a la UAF) y art. 33 (los registros
-- y los resultados de los análisis se conservan 10 años desde la fecha de la transacción).
--
-- El sistema no envía nada a la UAF: solo deja constancia de que el reporte se hizo (o por qué no hacía falta)
-- para que el oficial vea qué operaciones siguen pendientes. Una fila por operación (orden de venta), porque el
-- RTE se hace una sola vez por acto aunque lleguen más pagos parciales.
--
-- Se lee con RLS por concesionario y se escribe solo desde el servidor, como el resto de las tablas de
-- cumplimiento.

-- El acuse del reporte se adjunta al cliente, junto con el resto de su expediente.
alter table public.customer_attachments drop constraint customer_attachments_kind_check;
alter table public.customer_attachments add constraint customer_attachments_kind_check
  check (kind in (
    'identity', 'authorization', 'other', 'address_proof', 'company_registry', 'power_of_attorney', 'funds_origin',
    'cash_report_receipt'
  ));

create table public.cash_transaction_reports (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers (id) on delete cascade,
  sale_order_id uuid not null,
  -- sent: el reporte se envió a la UAF. not_required: el oficial revisó la operación y no corresponde reportarla.
  status text not null check (status in ('sent', 'not_required')),
  reported_on date,
  -- Número o referencia del acuse que entrega la UAF.
  reference text check (reference is null or char_length(btrim(reference)) between 1 and 120),
  -- Efectivo de la operación, en dólares, cuando se registró (queda como evidencia aunque luego cambien los datos).
  amount_usd numeric(14, 2) check (amount_usd is null or amount_usd >= 0),
  note text check (note is null or char_length(btrim(note)) between 2 and 500),
  recorded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cash_transaction_reports_order_unique unique (dealer_id, sale_order_id),
  -- Un registro no se pierde al borrar la orden: la Norma obliga a conservarlo 10 años.
  constraint cash_transaction_reports_order_fkey
    foreign key (dealer_id, sale_order_id) references public.sale_orders (dealer_id, id) on delete restrict,
  constraint cash_transaction_reports_status_details check (
    (status = 'sent' and reported_on is not null)
    or (status = 'not_required' and reported_on is null and reference is null and note is not null)
  )
);

create trigger cash_transaction_reports_updated before update on public.cash_transaction_reports
  for each row execute function public.set_updated_at();

alter table public.cash_transaction_reports enable row level security;
revoke all on table public.cash_transaction_reports from public, anon, authenticated, service_role;
grant select on table public.cash_transaction_reports to authenticated;
grant all on table public.cash_transaction_reports to service_role;

-- Los datos de cumplimiento los leen los mismos roles que ven el panel (sin el rol de solo lectura).
create policy cash_transaction_reports_select
  on public.cash_transaction_reports for select to authenticated
  using (
    dealer_id = (select public.current_dealer_id())
    and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))
  );
