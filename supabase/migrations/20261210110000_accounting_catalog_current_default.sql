-- La migración 20261209174507 rellenó is_current por prefijo de código: marcó como NO corrientes
-- las cuentas de activo y pasivo cuyo código empieza por 12, 15, 22 o 25. Esa numeración no es
-- universal: en el catálogo demo deja «Cuentas por Cobrar Clientes» (1201) como activo no
-- corriente y «ITBIS por Pagar» (2201) y «Tasas y Cargos por Pagar» (2202) como pasivo no
-- corriente, y el balance general sale mal clasificado.
--
-- Una cuenta nueva ya nace corriente (fill_accounting_account_classification). Aquí se revierte
-- solo el relleno por prefijo: lo no corriente lo marca el contador desde el catálogo
-- (Editar → Clasificación) o con la columna «Corriente» al importar.

update public.accounting_accounts
set is_current = true
where group_key in ('asset', 'liability')
  and is_current = false
  and (code like '12%' or code like '15%' or code like '22%' or code like '25%');
