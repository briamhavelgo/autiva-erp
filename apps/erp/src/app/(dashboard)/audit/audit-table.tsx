"use client";

import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { fmtDateTime } from "@/lib/format";

const ACTION_LABELS: Record<string, string> = {
  create: "Creación",
  update: "Actualización",
  delete: "Eliminación",
  login: "Inicio de sesión",
  status_change: "Cambio de estado",
  ncf: "Emisión NCF",
  custom: "Evento"
};

const ACTION_VARIANTS: Record<string, "default" | "success" | "warning" | "info" | "secondary" | "outline" | "destructive" | "brand"> = {
  create: "success",
  update: "info",
  delete: "destructive",
  login: "secondary",
  status_change: "warning",
  ncf: "brand",
  custom: "outline"
};

export interface AuditRow {
  id: string;
  created_at: string;
  action: string;
  entity: string | null;
  entity_id: string | null;
  meta: string;
  actor: string | null;
}

const columns: Column<AuditRow>[] = [
  {
    key: "created_at",
    header: "Fecha",
    sortValue: (l) => l.created_at,
    cell: (l) => <span className="whitespace-nowrap text-xs">{fmtDateTime(l.created_at)}</span>
  },
  {
    key: "action",
    header: "Acción",
    sortValue: (l) => l.action,
    cell: (l) => (
      <StatusBadge value={l.action} labels={ACTION_LABELS} variants={ACTION_VARIANTS} fallback="outline" />
    )
  },
  { key: "entity", header: "Entidad", cell: (l) => <span className="text-xs">{l.entity ?? "-"}</span> },
  { key: "entity_id", header: "ID", hideOnMobile: true, cell: (l) => <span className="font-mono text-xs">{l.entity_id ? l.entity_id.slice(0, 8) : "-"}</span> },
  { key: "meta", header: "Detalle", cell: (l) => <span className="block max-w-[300px] truncate text-xs">{l.meta || "-"}</span> },
  { key: "actor", header: "Usuario", cell: (l) => <span className="text-xs">{l.actor ?? "sistema"}</span> }
];

export function AuditTable({ data }: { data: AuditRow[] }) {
  return (
    <DataTable
      data={data}
      columns={columns}
      searchKeys={["action", "entity", "meta", "actor"]}
      searchPlaceholder="Buscar por acción, entidad, detalle o usuario…"
      emptyTitle="Sin registros de auditoría"
      pageSize={20}
    />
  );
}
