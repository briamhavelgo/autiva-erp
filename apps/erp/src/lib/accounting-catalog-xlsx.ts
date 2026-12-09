import * as XLSX from "xlsx";
import {
  catalogCashFlowLabel,
  catalogCurrentLabel,
  catalogGroupLabel,
  type CatalogRow
} from "@/lib/accounting-catalog-export";

export function buildAccountingCatalogXlsx(rows: CatalogRow[], statusLabel = "Todas"): XLSX.WorkBook {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Catálogo de cuentas"],
    ["Filtro", statusLabel],
    ["Nivel", "Código", "Nombre", "Grupo", "Imputable", "Corriente", "Flujo de efectivo", "Estado"],
    ...rows.map((row) => [
      row.level,
      row.code,
      row.name,
      catalogGroupLabel(row.group_key),
      row.is_postable ? "Detalle" : "General",
      catalogCurrentLabel(row),
      catalogCashFlowLabel(row.cash_flow_category),
      row.is_active ? "Activa" : "Inactiva"
    ])
  ]);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Catálogo de cuentas");
  return workbook;
}
