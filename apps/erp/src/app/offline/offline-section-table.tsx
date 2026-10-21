"use client";

import { DataTable, type Column } from "@/components/data-table";
import type { OfflineSection } from "@/lib/offline-snapshot";

type Row = { id: string } & Record<string, string>;

export function OfflineSectionTable({ section }: { section: OfflineSection }) {
  const data: Row[] = section.rows.map((row) => ({ id: row.id, ...row.cells }));
  const columns: Column<Row>[] = section.columns.map((column) => ({
    key: column.key,
    header: column.label,
    cell: (row) => row[column.key] ?? "—",
    sortValue: (row) => row[column.key] ?? "",
    className: column.align === "right" ? "text-right" : undefined
  }));

  return (
    <DataTable
      data={data}
      columns={columns}
      searchKeys={section.columns.map((column) => column.key)}
      searchPlaceholder={`Buscar en ${section.label.toLowerCase()}…`}
      emptyTitle={`Sin datos en ${section.label.toLowerCase()}`}
      emptyDescription="El paquete offline no incluye registros para esta sección."
      pageSize={10}
    />
  );
}
