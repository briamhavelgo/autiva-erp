-- =====================================================================
-- 37_dgii_609.sql — Pagos por servicios al exterior (formato 609).
-- Registro por pago con los 13 campos oficiales y expediente del TXT.
-- Catálogos (tipo/detalle de servicio, países ISO numérico) viven en
-- apps/erp/src/lib/dgii-609-catalog.ts.
-- =====================================================================

create table public.foreign_service_payments (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  beneficiary_name text not null check (length(btrim(beneficiary_name)) between 1 and 115),
  beneficiary_type smallint not null check (beneficiary_type in (1, 2)),
  beneficiary_id text not null check (length(btrim(beneficiary_id)) between 4 and 20 and beneficiary_id !~ '[|\r\n]'),
  country_code text not null check (country_code ~ '^\d{3}$'),
  service_type smallint not null check (service_type between 1 and 8),
  service_detail smallint not null check (service_detail in (11, 12, 21, 22, 23, 24, 31, 32, 33, 41, 42, 51, 52, 53, 54, 61, 62, 63, 64, 65, 71, 81, 82, 83, 84)),
  related_party boolean not null default false,
  document_number text not null check (length(btrim(document_number)) between 1 and 30 and document_number !~ '[|\r\n]'),
  document_date date not null,
  currency public.currency not null default 'DOP',
  exchange_rate numeric(14, 6) not null default 1 check (exchange_rate > 0),
  amount numeric(14, 2) not null check (amount > 0),
  renta_presunta numeric(14, 2) not null default 0 check (renta_presunta >= 0),
  isr_retained numeric(14, 2) not null default 0 check (isr_retained >= 0),
  isr_retained_at date,
  notes text,
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, dealer_id),
  check (isr_retained = 0 or isr_retained_at is not null)
);

create index foreign_service_payments_dealer_date_idx
  on public.foreign_service_payments (dealer_id, document_date);
create index foreign_service_payments_dealer_retention_idx
  on public.foreign_service_payments (dealer_id, isr_retained_at);

create trigger foreign_service_payments_updated before update on public.foreign_service_payments
  for each row execute function public.set_updated_at();

comment on table public.foreign_service_payments is 'Payments for services rendered by non-resident providers, reported monthly in DGII format 609.';

create table public.sales_tax_609_reports (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  period text not null check (period ~ '^\d{4}(0[1-9]|1[0-2])$'),
  format_version text not null,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  record_count integer not null check (record_count between 1 and 5000),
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
  check (file_path = dealer_id::text || '/609/' || id::text || '.txt'),
  check (receipt_file_path is null
    or (
      receipt_file_path like dealer_id::text || '/609/' || id::text || '/receipt-%'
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

create index sales_tax_609_reports_dealer_period_idx
  on public.sales_tax_609_reports (dealer_id, period, generated_at desc);

create trigger sales_tax_609_reports_updated before update on public.sales_tax_609_reports
  for each row execute function public.set_updated_at();

comment on table public.sales_tax_609_reports is 'Archived DGII 609 (foreign service payments) TXT files with hash and manual OFV presentation tracking.';

alter table public.foreign_service_payments enable row level security;
alter table public.sales_tax_609_reports enable row level security;

revoke all on public.foreign_service_payments, public.sales_tax_609_reports from anon, authenticated;
grant select on public.foreign_service_payments, public.sales_tax_609_reports to authenticated;
grant all on public.foreign_service_payments, public.sales_tax_609_reports to service_role;

create policy foreign_service_payments_select on public.foreign_service_payments
  for select to authenticated
  using ((dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))) or (select public.is_superadmin()));

create policy sales_tax_609_reports_select on public.sales_tax_609_reports
  for select to authenticated
  using ((dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))) or (select public.is_superadmin()));
