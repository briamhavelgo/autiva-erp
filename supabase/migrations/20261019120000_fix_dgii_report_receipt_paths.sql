-- =====================================================================
-- Fix receipt_file_path checks after the timestamped 606/607 tables exist.
-- The sequential migration 35 runs before 20261013203154 on a fresh reset,
-- so the 606 check must be re-applied here. Idempotent on already-migrated
-- databases.
-- =====================================================================

alter table public.supplier_tax_606_reports
  drop constraint if exists supplier_tax_606_reports_check1;
alter table public.supplier_tax_606_reports
  drop constraint if exists supplier_tax_606_reports_receipt_path_check;
alter table public.supplier_tax_606_reports
  add constraint supplier_tax_606_reports_receipt_path_check check (
    receipt_file_path is null
    or (
      receipt_file_path like dealer_id::text || '/606/' || id::text || '/receipt-%'
      and lower(split_part(receipt_file_path, '.', -1)) in ('pdf', 'jpg', 'jpeg', 'png')
    )
  );

alter table public.sales_tax_607_reports
  drop constraint if exists sales_tax_607_reports_check1;
alter table public.sales_tax_607_reports
  drop constraint if exists sales_tax_607_reports_receipt_path_check;
alter table public.sales_tax_607_reports
  add constraint sales_tax_607_reports_receipt_path_check check (
    receipt_file_path is null
    or (
      receipt_file_path like dealer_id::text || '/607/' || id::text || '/receipt-%'
      and lower(split_part(receipt_file_path, '.', -1)) in ('pdf', 'jpg', 'jpeg', 'png')
    )
  );
