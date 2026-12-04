"use client";

import { Pencil } from "lucide-react";
import { Button, Input, Label } from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { StatusBadge } from "@/components/status-badge";
import { fmtDate } from "@/lib/format";
import {
  FISCAL_SERIES_STATUS_LABELS,
  FISCAL_SERIES_STATUS_VARIANTS,
  formatSeriesNumber,
  type FiscalSeriesView
} from "@/lib/fiscal-series";
import { updateFiscalSeriesAction } from "./actions";

function EditSeriesDialog({ row }: { row: FiscalSeriesView }) {
  const id = `series-${row.id}`;
  return (
    <FormDialog
      title={`Serie fiscal ${row.ncfType}`}
      description="Los datos del rango salen de la autorización de DGII. El siguiente número nunca puede ser menor que el último emitido."
      action={updateFiscalSeriesAction}
      submitLabel="Guardar serie"
      hiddenInputs={[{ name: "sequence_id", value: row.id }]}
      trigger={<Button variant="outline" size="sm"><Pencil className="h-3.5 w-3.5" /> Editar</Button>}
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`${id}-start`}>Rango desde</Label>
            <Input id={`${id}-start`} name="range_start" inputMode="numeric" defaultValue={row.rangeStart ?? ""} placeholder="1" />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-end`}>Rango hasta</Label>
            <Input id={`${id}-end`} name="range_end" inputMode="numeric" defaultValue={row.rangeEnd ?? ""} placeholder="500" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-2">
            <Label htmlFor={`${id}-expires`}>Vence</Label>
            <Input id={`${id}-expires`} name="expires_at" type="date" defaultValue={row.expiresAt ?? ""} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-auth`}>Nº de autorización</Label>
            <Input id={`${id}-auth`} name="authorization_number" maxLength={60} defaultValue={row.authorizationNumber ?? ""} />
          </div>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`${id}-next`}>Siguiente número</Label>
          <Input id={`${id}-next`} name="next_number" inputMode="numeric" placeholder={`Hoy: ${row.nextNumber}. Déjalo vacío para no cambiarlo`} />
          <p className="text-xs text-muted-foreground">Para empezar en el 153, escribe 153. La siguiente factura saldrá como {formatSeriesNumber(row.prefix, row.ncfType, 153)}.</p>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="enabled" defaultChecked={row.enabled} className="h-4 w-4 rounded border-primary" />
          Habilitada para emitir
        </label>
      </div>
    </FormDialog>
  );
}

const columns = (canEdit: boolean): Column<FiscalSeriesView>[] => [
  { key: "ncf_type", header: "Tipo", sortValue: (s) => s.ncfType, cell: (s) => <span className="font-mono">{s.ncfType}</span> },
  { key: "next", header: "Siguiente", className: "text-right", cell: (s) => <span className="font-mono">{s.next}</span> },
  {
    key: "range",
    header: "Rango autorizado",
    cell: (s) =>
      s.rangeStart !== null && s.rangeEnd !== null ? (
        <span className="font-mono text-xs">{String(s.rangeStart).padStart(8, "0")} – {String(s.rangeEnd).padStart(8, "0")}</span>
      ) : (
        <span className="text-muted-foreground">Sin rango</span>
      )
  },
  {
    key: "remaining",
    header: "Quedan",
    className: "text-right",
    sortValue: (s) => s.remaining ?? Number.MAX_SAFE_INTEGER,
    cell: (s) => (s.remaining === null ? "-" : s.remaining.toLocaleString("es-DO"))
  },
  {
    key: "expires",
    header: "Vence",
    sortValue: (s) => s.expiresAt ?? "9999-12-31",
    cell: (s) =>
      s.expiresAt ? (
        <span>{fmtDate(s.expiresAt)}{s.daysToExpiry !== null && s.daysToExpiry >= 0 ? <span className="text-xs text-muted-foreground"> · {s.daysToExpiry} {s.daysToExpiry === 1 ? "día" : "días"}</span> : null}</span>
      ) : (
        "-"
      )
  },
  { key: "authorization", header: "Autorización", cell: (s) => s.authorizationNumber ?? "-" },
  {
    key: "status",
    header: "Estado",
    sortValue: (s) => s.status,
    cell: (s) => <StatusBadge value={s.status} labels={FISCAL_SERIES_STATUS_LABELS} variants={FISCAL_SERIES_STATUS_VARIANTS} />
  },
  ...(canEdit
    ? [{ key: "action", header: "Acción", cell: (s: FiscalSeriesView) => <EditSeriesDialog row={s} /> } satisfies Column<FiscalSeriesView>]
    : [])
];

export function FiscalSeriesClient({ rows, canEdit }: { rows: FiscalSeriesView[]; canEdit: boolean }) {
  return (
    <div className="space-y-3">
      <DataTable data={rows} columns={columns(canEdit)} emptyTitle="Sin secuencias NCF" pageSize={10} />
      {canEdit ? null : (
        <p className="text-xs text-muted-foreground">Solo el propietario, administración o SuperAdmin pueden cambiar la serie fiscal.</p>
      )}
    </div>
  );
}
