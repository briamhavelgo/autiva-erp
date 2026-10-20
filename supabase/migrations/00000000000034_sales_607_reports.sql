-- =====================================================================
-- 34_sales_607_reports.sql — Expediente de los TXT 607 (ventas).
-- Espejo de supplier_tax_606_reports para el formato oficial de ventas:
-- archiva archivo + hash + período + prevalidación/OFV manual del dealer.
-- =====================================================================

create table public.sales_tax_607_reports (
  id uuid primary key default gen_random_uuid(),
  dealer_id uuid not null references public.dealers on delete cascade,
  period text not null check (period ~ '^\d{4}(0[1-9]|1[0-2])$'),
  format_version text not null,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  record_count integer not null check (record_count between 1 and 65000),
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
  check (file_path = dealer_id::text || '/607/' || id::text || '.txt'),
  check (receipt_file_path is null or receipt_file_path = dealer_id::text || '/607/' || id::text || '/receipt.' || split_part(receipt_file_path, '.', 2)),
  check (
    (prevalidation_status = 'pending' and prevalidated_at is null and prevalidated_by is null)
    or (prevalidation_status <> 'pending' and prevalidated_at is not null and prevalidated_by is not null)
  ),
  check (
    (submission_status = 'not_submitted' and submitted_at is null and submitted_by is null)
    or (submission_status <> 'not_submitted' and submitted_at is not null and submitted_by is not null)
  )
);

create index sales_tax_607_reports_dealer_period_idx
  on public.sales_tax_607_reports (dealer_id, period, generated_at desc);

create trigger sales_tax_607_reports_updated before update on public.sales_tax_607_reports
  for each row execute function public.set_updated_at();

comment on table public.sales_tax_607_reports is 'Archived DGII 607 (sales) TXT files with hash and manual OFV presentation tracking.';

alter table public.sales_tax_607_reports enable row level security;

revoke all on public.sales_tax_607_reports from anon, authenticated;
grant select on public.sales_tax_607_reports to authenticated;
grant all on public.sales_tax_607_reports to service_role;

create policy sales_tax_607_reports_select on public.sales_tax_607_reports
  for select to authenticated
  using ((dealer_id = (select public.current_dealer_id()) and (select public.has_role(array['owner', 'admin', 'manager', 'finance']))) or (select public.is_superadmin()));
