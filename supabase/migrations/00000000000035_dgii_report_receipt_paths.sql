-- =====================================================================
-- 35_dgii_report_receipt_paths.sql — Corrige el check de receipt_file_path
-- de los expedientes 606/607: la app sube "receipt-<uuid>.<ext>" (nombre
-- único por subida, sin sobrescribir), pero el check original exigía
-- "receipt.<ext>" y rechazaba toda constancia.
-- =====================================================================

-- La tabla 606 nace en una migración con timestamp posterior; en un `db reset`
-- esta migración secuencial se ejecuta antes. El guard permite el reset y la
-- migración 20261019120000 aplica el mismo check cuando la tabla ya existe.
do $$
begin
  if to_regclass('public.supplier_tax_606_reports') is not null then
    alter table public.supplier_tax_606_reports
      drop constraint supplier_tax_606_reports_check1;
    alter table public.supplier_tax_606_reports
      add constraint supplier_tax_606_reports_receipt_path_check check (
        receipt_file_path is null
        or (
          receipt_file_path like dealer_id::text || '/606/' || id::text || '/receipt-%'
          and lower(split_part(receipt_file_path, '.', -1)) in ('pdf', 'jpg', 'jpeg', 'png')
        )
      );
  end if;
end $$;

alter table public.sales_tax_607_reports
  drop constraint sales_tax_607_reports_check1;
alter table public.sales_tax_607_reports
  add constraint sales_tax_607_reports_receipt_path_check check (
    receipt_file_path is null
    or (
      receipt_file_path like dealer_id::text || '/607/' || id::text || '/receipt-%'
      and lower(split_part(receipt_file_path, '.', -1)) in ('pdf', 'jpg', 'jpeg', 'png')
    )
  );
