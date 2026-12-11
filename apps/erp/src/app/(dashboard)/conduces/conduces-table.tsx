"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge, Button, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import { DataTable, type Column } from "@/components/data-table";
import { ExitStateBadge, ReturnExitDialog, VoidExitDialog, formatFuel, formatKm } from "@/components/vehicle-exit-dialogs";
import { fmtDateTime } from "@/lib/format";
import { EXIT_STATE_FILTERS, EXIT_STATE_FILTER_LABELS, type ExitStateFilter } from "@/lib/vehicle-exit-filters";
import { VEHICLE_EXIT_REASONS, exitHandoffLabel, exitRouteLabel, vehicleExitReasonLabel, type VehicleExitReason, type VehicleExitState } from "@/lib/vehicle-exits";
import { NewConduceDialog } from "./new-conduce-dialog";

export interface ConduceRow {
  id: string;
  conduce_no: string;
  vehicle_id: string;
  vehicle_label: string;
  reason: string;
  customer_name: string | null;
  driver_name: string | null;
  out_at: string;
  returned_at: string | null;
  expected_return_at: string | null;
  odometer_out: number | null;
  odometer_in: number | null;
  fuel_out: string | null;
  fuel_in: string | null;
  void_reason: string | null;
  signed_at: string | null;
  sale_order_id: string | null;
  from_location: string | null;
  to_location: string | null;
  handed_over_by: string | null;
  received_by: string | null;
  return_received_by: string | null;
  state: VehicleExitState;
}

export interface VehicleOption {
  id: string;
  label: string;
}

interface Props {
  data: ConduceRow[];
  totalCount: number;
  filters: { state: ExitStateFilter; reason: VehicleExitReason | null; from: string | null; to: string | null };
  canEdit: boolean;
  canVoid: boolean;
  vehicleOptions: VehicleOption[];
}

export function ConducesTable({ data, totalCount, filters, canEdit, canVoid, vehicleOptions }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

  // Cambiar un filtro conserva la búsqueda y vuelve a la primera página.
  const setFilter = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams?.toString());
    if (value) next.set(key, value); else next.delete(key);
    next.set("page", "1");
    router.push(`/conduces?${next.toString()}`);
  };

  const columns: Column<ConduceRow>[] = [
    {
      key: "conduce_no",
      header: "No.",
      cell: (row) => <Link href={`/conduces/${row.id}`} className="whitespace-nowrap font-medium text-primary hover:underline">{row.conduce_no}</Link>
    },
    {
      key: "vehicle",
      header: "Vehículo",
      cell: (row) => <Link href={`/inventory/${row.vehicle_id}`} className="hover:underline">{row.vehicle_label}</Link>
    },
    { key: "reason", header: "Motivo", hideOnMobile: true, cell: (row) => vehicleExitReasonLabel(row.reason) },
    { key: "customer", header: "Cliente", hideOnMobile: true, cell: (row) => row.customer_name ?? "-" },
    { key: "route", header: "Ubicación", hideOnMobile: true, cell: (row) => exitRouteLabel(row.from_location, row.to_location) },
    { key: "handoff", header: "Entrega / recibe", hideOnMobile: true, cell: (row) => exitHandoffLabel(row) },
    { key: "out_at", header: "Salida", cell: (row) => fmtDateTime(row.out_at) },
    {
      key: "return",
      header: "Retorno",
      hideOnMobile: true,
      cell: (row) => row.returned_at
        ? fmtDateTime(row.returned_at)
        : row.expected_return_at && row.state !== "voided"
          ? <span className="text-xs text-muted-foreground">Esperado {fmtDateTime(row.expected_return_at)}</span>
          : "-"
    },
    { key: "km", header: "Km", hideOnMobile: true, cell: (row) => <span className="whitespace-nowrap">{formatKm(row.odometer_out, row.odometer_in)}</span> },
    { key: "fuel", header: "Combustible", hideOnMobile: true, cell: (row) => <span className="whitespace-nowrap">{formatFuel(row.fuel_out, row.fuel_in)}</span> },
    { key: "state", header: "Estado", cell: (row) => <ExitStateBadge state={row.state} voidReason={row.void_reason} /> },
    {
      key: "signed",
      header: "Firma",
      hideOnMobile: true,
      cell: (row) => row.signed_at ? <Badge variant="success">Firmado</Badge> : row.state === "voided" ? "-" : <Badge variant="outline">Sin firma</Badge>
    },
    {
      key: "actions",
      header: "",
      cell: (row) => canEdit ? (
        <div className="flex gap-2">
          <Button asChild size="sm" variant="outline"><a href={`/api/conduces/${row.id}/pdf`} target="_blank" rel="noopener noreferrer">Imprimir</a></Button>
          {(row.state === "open" || row.state === "overdue") && !row.sale_order_id ? <ReturnExitDialog exit={row} vehicleId={row.vehicle_id} /> : null}
          {canVoid && row.state !== "voided" ? <VoidExitDialog exit={row} vehicleId={row.vehicle_id} /> : null}
        </div>
      ) : null
    }
  ];

  return (
    <DataTable
      data={data}
      columns={columns}
      searchPlaceholder="Buscar por número, vehículo, cliente o chofer…"
      emptyTitle="Sin conduces"
      emptyDescription="No hay conduces con estos filtros."
      pageSize={10}
      serverPagination
      totalServerCount={totalCount}
      toolbar={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Select value={filters.state} onValueChange={(value) => setFilter("state", value === "all" ? null : value)}>
            <SelectTrigger className="h-9 w-56" aria-label="Estado"><SelectValue placeholder="Estado" /></SelectTrigger>
            <SelectContent>
              {EXIT_STATE_FILTERS.map((state) => (
                <SelectItem key={state} value={state}>{EXIT_STATE_FILTER_LABELS[state]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={filters.reason ?? "all"} onValueChange={(value) => setFilter("reason", value === "all" ? null : value)}>
            <SelectTrigger className="h-9 w-44" aria-label="Motivo"><SelectValue placeholder="Motivo" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los motivos</SelectItem>
              {VEHICLE_EXIT_REASONS.map((reason) => (
                <SelectItem key={reason} value={reason}>{vehicleExitReasonLabel(reason)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input type="date" className="h-9 w-40" aria-label="Desde" value={filters.from ?? ""} onChange={(event) => setFilter("from", event.target.value || null)} />
          <Input type="date" className="h-9 w-40" aria-label="Hasta" value={filters.to ?? ""} onChange={(event) => setFilter("to", event.target.value || null)} />
          {filters.state !== "all" || filters.reason || filters.from || filters.to ? (
            <Button type="button" variant="ghost" size="sm" onClick={() => router.push("/conduces")}>Limpiar filtros</Button>
          ) : null}
          {canEdit ? <NewConduceDialog vehicleOptions={vehicleOptions} /> : null}
        </div>
      }
    />
  );
}
