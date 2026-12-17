"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, CardContent, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { ArrowRightLeft, Download } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { FormDialog } from "@/components/form-dialog";
import { ReturnExitDialog } from "@/components/vehicle-exit-dialogs";
import { toCsv } from "@/lib/csv";
import { fmtDateTime } from "@/lib/format";
import { canEditModule, type Role } from "@/lib/permissions";
import { triggerDownload } from "@/lib/templates/excel-generator";
import { vehicleExitReasonLabel } from "@/lib/vehicle-exits";
import {
  DEFAULT_WORKSHOP_VEHICLE_FILTERS,
  WORKSHOP_EXIT_REASON_FILTERS,
  WORKSHOP_FILTER_ALL,
  WORKSHOP_FILTER_UNCATALOGED,
  WORKSHOP_STATE_FILTERS,
  WORKSHOP_STATE_FILTER_LABELS,
  WORKSHOP_VEHICLE_STATE_LABELS,
  filterWorkshopVehicleRows,
  hasActiveWorkshopFilters,
  repairStatusLabel,
  workshopVehicleKpis,
  type WorkshopVehicleFilters,
  type WorkshopVehicleRow,
  type WorkshopVehicleState
} from "@/lib/workshop-vehicles";
import { WORKSHOP_KIND_LABELS, workshopKindLabel, type WorkshopKind } from "@/lib/workshops";
import { returnWorkshopExitAction, transferWorkshopAction } from "./actions";

export interface WorkshopFilterOption {
  id: string;
  name: string;
  kind: string;
  is_active: boolean;
}

const STATE_BADGE: Record<WorkshopVehicleState, "warning" | "destructive" | "success"> = {
  inside: "warning",
  overdue: "destructive",
  returned: "success"
};

/** Pasa el vehículo a otro taller: cierra el conduce abierto y abre uno nuevo hacia el taller elegido. */
function TransferDialog({ row, workshops }: { row: WorkshopVehicleRow; workshops: WorkshopFilterOption[] }) {
  const targets = workshops.filter((workshop) => workshop.is_active && workshop.id !== row.workshop_id);
  return (
    <FormDialog
      title={`Trasladar ${row.vehicle_label}`}
      description={`Cierra el conduce ${row.conduce_no} y abre uno nuevo hacia el taller que elijas. Hoy está en ${row.workshop_name}.`}
      action={transferWorkshopAction}
      submitLabel="Trasladar"
      hiddenInputs={[{ name: "exit_id", value: row.exit_id ?? "" }]}
      trigger={<Button type="button" size="sm" variant="outline"><ArrowRightLeft className="mr-1 h-4 w-4" aria-hidden="true" />Trasladar</Button>}
    >
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor={`tr-workshop-${row.key}`}>Taller destino *</Label>
          <Select name="workshop_id">
            <SelectTrigger id={`tr-workshop-${row.key}`}><SelectValue placeholder="Elige un taller" /></SelectTrigger>
            <SelectContent>
              {targets.map((workshop) => (
                <SelectItem key={workshop.id} value={workshop.id}>{workshop.name} · {workshopKindLabel(workshop.kind)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          {targets.length === 0 ? <p className="text-xs text-muted-foreground">No hay otro taller activo. Crea uno en la pestaña Talleres.</p> : null}
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`tr-received-${row.key}`}>Quién lo recibe</Label>
          <Input id={`tr-received-${row.key}`} name="received_by" maxLength={120} placeholder="Persona que recibe en el taller destino" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`tr-notes-${row.key}`}>Notas</Label>
          <Input id={`tr-notes-${row.key}`} name="notes" maxLength={1000} />
        </div>
      </div>
    </FormDialog>
  );
}

function Kpi({ label, value, tone }: { label: string; value: string | number; tone?: "danger" }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className={`text-2xl font-semibold ${tone === "danger" && Number(value) > 0 ? "text-destructive" : ""}`}>{value}</p>
      </CardContent>
    </Card>
  );
}

export function WorkshopVehiclesTab({
  rows,
  workshops,
  mechanics,
  role
}: {
  rows: WorkshopVehicleRow[];
  workshops: WorkshopFilterOption[];
  mechanics: { id: string; full_name: string | null }[];
  role: string;
}) {
  const [filters, setFilters] = useState<WorkshopVehicleFilters>(DEFAULT_WORKSHOP_VEHICLE_FILTERS);
  const set = <K extends keyof WorkshopVehicleFilters>(key: K, value: WorkshopVehicleFilters[K]) =>
    setFilters((current) => ({ ...current, [key]: value }));

  // Devolver y trasladar son del módulo Taller: quien trabaja aquí no necesita editar inventario.
  const canMove = canEditModule(role as Role, "workshop");
  // El resumen cuenta todo lo que hay adentro, no solo lo que dejan ver los filtros.
  const kpis = useMemo(() => workshopVehicleKpis(rows), [rows]);
  const visible = useMemo(() => filterWorkshopVehicleRows(rows, filters), [rows, filters]);

  const columns: Column<WorkshopVehicleRow>[] = [
    {
      key: "vehicle",
      header: "Vehículo",
      sortValue: (row) => row.vehicle_label,
      cell: (row) => (
        <div>
          <Link href={`/inventory/${row.vehicle_id}`} className="font-medium hover:underline">{row.vehicle_label}</Link>
          {row.vin ? <span className="block font-mono text-[11px] text-muted-foreground">{row.vin}</span> : null}
        </div>
      )
    },
    {
      key: "workshop",
      header: "Taller",
      sortValue: (row) => row.workshop_name,
      cell: (row) => (
        <div>
          <span>{row.workshop_name}</span>
          {row.workshop_kind ? <span className="block text-[11px] text-muted-foreground">{workshopKindLabel(row.workshop_kind)}</span> : null}
          {!row.in_catalog && row.exit_id ? <span className="block text-[11px] text-muted-foreground">Fuera del catálogo</span> : null}
        </div>
      )
    },
    { key: "reason", header: "Motivo", hideOnMobile: true, sortValue: (row) => row.reason ?? "", cell: (row) => (row.reason ? vehicleExitReasonLabel(row.reason) : "Reparación") },
    {
      key: "conduce",
      header: "Conduce",
      hideOnMobile: true,
      sortValue: (row) => row.conduce_no ?? "",
      cell: (row) => row.exit_id
        ? <Link href={`/conduces/${row.exit_id}`} className="whitespace-nowrap font-medium text-primary hover:underline">{row.conduce_no}</Link>
        : <Badge variant="outline">Sin conduce</Badge>
    },
    {
      key: "order",
      header: "Orden",
      hideOnMobile: true,
      sortValue: (row) => row.ro_no ?? "",
      cell: (row) => row.ro_no
        ? <div><span className="font-medium">{row.ro_no}</span><span className="block text-[11px] text-muted-foreground">{repairStatusLabel(row.order_status)}</span></div>
        : <span className="text-muted-foreground">-</span>
    },
    {
      key: "mechanics",
      header: "Mecánico",
      hideOnMobile: true,
      cell: (row) => row.mechanic_names.length ? row.mechanic_names.join(", ") : <span className="text-muted-foreground">-</span>
    },
    { key: "entered", header: "Entró", sortValue: (row) => row.entered_at, cell: (row) => <span className="whitespace-nowrap">{fmtDateTime(row.entered_at)}</span> },
    {
      key: "expected",
      header: "Regreso",
      hideOnMobile: true,
      sortValue: (row) => row.returned_at ?? row.expected_return_at ?? "",
      cell: (row) => row.returned_at
        ? <span className="whitespace-nowrap">{fmtDateTime(row.returned_at)}</span>
        : row.expected_return_at
          ? <span className="whitespace-nowrap text-xs text-muted-foreground">Esperado {fmtDateTime(row.expected_return_at)}</span>
          : "-"
    },
    { key: "days", header: "Días", className: "text-right", sortValue: (row) => row.days, cell: (row) => row.days },
    { key: "state", header: "Estado", sortValue: (row) => row.state, cell: (row) => <Badge variant={STATE_BADGE[row.state]}>{WORKSHOP_VEHICLE_STATE_LABELS[row.state]}</Badge> },
    {
      key: "actions",
      header: "",
      cell: (row) => canMove && row.exit_id && row.conduce_no && !row.returned_at
        ? (
          <div className="flex gap-2">
            <TransferDialog row={row} workshops={workshops} />
            <ReturnExitDialog exit={{ id: row.exit_id, conduce_no: row.conduce_no, out_at: row.entered_at, odometer_out: row.odometer_out }} vehicleId={row.vehicle_id} action={returnWorkshopExitAction} />
          </div>
        )
        : null
    }
  ];

  function exportCsv() {
    const header = ["Vehículo", "VIN", "Taller", "Tipo", "Motivo", "Conduce", "Orden", "Estado de la orden", "Mecánicos", "Entró", "Regreso esperado", "Regresó", "Días", "Estado"];
    const lines = visible.map((row) => [
      row.vehicle_label,
      row.vin,
      row.workshop_name,
      row.workshop_kind ? workshopKindLabel(row.workshop_kind) : "",
      row.reason ? vehicleExitReasonLabel(row.reason) : "Reparación",
      row.conduce_no ?? "Sin conduce",
      row.ro_no,
      row.order_status ? repairStatusLabel(row.order_status) : "",
      row.mechanic_names.join(", "),
      row.entered_at,
      row.expected_return_at,
      row.returned_at,
      row.days,
      WORKSHOP_VEHICLE_STATE_LABELS[row.state]
    ]);
    triggerDownload(new TextEncoder().encode(`﻿${toCsv(header, lines)}\r\n`), `vehiculos_en_talleres_${new Date().toISOString().slice(0, 10)}.csv`, "text/csv;charset=utf-8");
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Kpi label="Vehículos adentro" value={kpis.inside} />
        <Kpi label="Atrasados" value={kpis.overdue} tone="danger" />
        <Kpi label="Listos para recoger" value={kpis.ready} />
        <Kpi label="Sin conduce" value={kpis.withoutConduce} tone="danger" />
        <Kpi label="Promedio de días" value={kpis.averageDays} />
      </div>

      {kpis.byWorkshop.length ? (
        <div className="flex flex-wrap gap-2" aria-label="Vehículos por taller">
          {kpis.byWorkshop.map((item) => (
            <Badge key={item.name} variant="outline" className="gap-1">
              {item.name}<span className="font-semibold">{item.count}</span>
            </Badge>
          ))}
        </div>
      ) : null}

      <DataTable
        data={visible}
        columns={columns}
        searchKeys={["search"]}
        searchPlaceholder="Buscar por vehículo, VIN, conduce, orden o taller…"
        emptyTitle="Sin vehículos en talleres"
        emptyDescription={hasActiveWorkshopFilters(filters) ? "No hay vehículos con estos filtros." : "Cuando un vehículo salga a un taller o a pintura con un conduce, aparecerá aquí."}
        pageSize={10}
        toolbar={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Select value={filters.state} onValueChange={(value) => set("state", value as WorkshopVehicleFilters["state"])}>
              <SelectTrigger className="h-9 w-44" aria-label="Estado"><SelectValue /></SelectTrigger>
              <SelectContent>
                {WORKSHOP_STATE_FILTERS.map((state) => (
                  <SelectItem key={state} value={state}>{WORKSHOP_STATE_FILTER_LABELS[state]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.workshop} onValueChange={(value) => set("workshop", value)}>
              <SelectTrigger className="h-9 w-48" aria-label="Taller"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={WORKSHOP_FILTER_ALL}>Todos los talleres</SelectItem>
                <SelectItem value={WORKSHOP_FILTER_UNCATALOGED}>Fuera del catálogo</SelectItem>
                {workshops.map((workshop) => (
                  <SelectItem key={workshop.id} value={workshop.id}>{workshop.name}{workshop.is_active ? "" : " (inactivo)"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.kind} onValueChange={(value) => set("kind", value as WorkshopVehicleFilters["kind"])}>
              <SelectTrigger className="h-9 w-36" aria-label="Tipo de taller"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los tipos</SelectItem>
                {(Object.keys(WORKSHOP_KIND_LABELS) as WorkshopKind[]).map((kind) => (
                  <SelectItem key={kind} value={kind}>{WORKSHOP_KIND_LABELS[kind]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.reason} onValueChange={(value) => set("reason", value as WorkshopVehicleFilters["reason"])}>
              <SelectTrigger className="h-9 w-40" aria-label="Motivo"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los motivos</SelectItem>
                {WORKSHOP_EXIT_REASON_FILTERS.map((reason) => (
                  <SelectItem key={reason} value={reason}>{vehicleExitReasonLabel(reason)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.mechanic} onValueChange={(value) => set("mechanic", value)}>
              <SelectTrigger className="h-9 w-44" aria-label="Mecánico"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos los mecánicos</SelectItem>
                {mechanics.map((mechanic) => (
                  <SelectItem key={mechanic.id} value={mechanic.id}>{mechanic.full_name ?? "Sin nombre"}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.conduce} onValueChange={(value) => set("conduce", value as WorkshopVehicleFilters["conduce"])}>
              <SelectTrigger className="h-9 w-40" aria-label="Conduce"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Con y sin conduce</SelectItem>
                <SelectItem value="with">Con conduce</SelectItem>
                <SelectItem value="without">Sin conduce</SelectItem>
              </SelectContent>
            </Select>
            <Input type="date" className="h-9 w-40" aria-label="Entró desde" value={filters.from} onChange={(event) => set("from", event.target.value)} />
            <Input type="date" className="h-9 w-40" aria-label="Entró hasta" value={filters.to} onChange={(event) => set("to", event.target.value)} />
            {hasActiveWorkshopFilters(filters) ? (
              <Button type="button" variant="ghost" size="sm" onClick={() => setFilters(DEFAULT_WORKSHOP_VEHICLE_FILTERS)}>Limpiar filtros</Button>
            ) : null}
            <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={visible.length === 0}>
              <Download className="mr-1 h-4 w-4" aria-hidden="true" />Exportar CSV
            </Button>
          </div>
        }
      />
    </div>
  );
}
