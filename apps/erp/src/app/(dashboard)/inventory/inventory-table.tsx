"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { Badge, Button, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@autiva/ui/components";
import Link from "next/link";
import { Plus, Car } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { Can } from "@/components/permissions-context";
import { ExportDropdown } from "@/components/templates/export-dropdown";
import { ImportWizardDialog } from "@/components/templates/import-wizard-dialog";
import { fmtDateTime, fmtMoney, VEHICLE_STATUS_LABELS, VEHICLE_STATUS_VARIANTS } from "@/lib/format";
import { VEHICLE_TRACKING_LABELS } from "@/lib/vehicle-tracking";
import { importVehiclesAction } from "./actions";

export interface VehicleRow {
  id: string;
  stock_no: string;
  vin: string;
  make: string;
  model: string;
  year: number;
  color: string | null;
  mileage: number;
  status: string;
  stage?: string | null;
  /** Conduce abierto: el vehículo está fuera del dealer. */
  outExit?: {
    exitId: string;
    conduceNo: string;
    destination: string;
    responsible: string | null;
    outAt: string;
    overdue: boolean;
  } | null;
  engine?: string | null;
  transmission?: string | null;
  source?: string;
  lot_number?: string | null;
  purchase_price?: number | null;
  purchase_currency?: string;
  cif_usd?: number | null;
  co2_g_km?: number | null;
  list_price: number;
  list_currency: string;
  location?: string | null;
  description?: string | null;
  photos?: string[];
  acquired_at?: string | null;
  cif_issued_at?: string | null;
  arrived_at?: string | null;
}

const columns: Column<VehicleRow>[] = [
  {
    key: "photo",
    header: "Foto",
    hideOnMobile: true,
    cell: (v) => {
      const firstPhoto = v.photos && v.photos.length > 0 ? v.photos[0] : null;
      return firstPhoto ? (
        <div className="relative h-10 w-10 overflow-hidden rounded border bg-muted shrink-0">
          <Image src={firstPhoto} alt={`${v.make} ${v.model}`} fill sizes="40px" className="object-cover" />
        </div>
      ) : (
        <div role="img" aria-label="Sin foto" className="flex h-10 w-10 items-center justify-center rounded border bg-muted/50 text-muted-foreground shrink-0">
          <Car className="h-5 w-5" aria-hidden="true" />
        </div>
      );
    }
  },
  {
    key: "stock_no",
    header: "Stock",
    sortValue: (v) => v.stock_no,
    cell: (v) => (
      <Link href={`/inventory/${v.id}`} className="font-medium text-brand hover:underline">
        {v.stock_no}
      </Link>
    )
  },
  {
    key: "vehicle",
    header: "Vehículo",
    sortValue: (v) => `${v.make} ${v.model} ${v.year}`,
    cell: (v) => (
      <span>
        {v.make} {v.model} {v.year}
        {v.color ? <span className="text-muted-foreground"> · {v.color}</span> : null}
      </span>
    )
  },
  {
    key: "vin",
    header: "VIN",
    sortValue: (v) => v.vin,
    cell: (v) => <span className="font-mono text-xs">{v.vin}</span>
  },
  {
    key: "mileage",
    header: "Millaje",
    sortValue: (v) => v.mileage,
    cell: (v) => (
      <div>
        <span className="font-medium text-foreground">{v.mileage.toLocaleString("es-DO")} km</span>
        <span className="block text-[11px] text-muted-foreground">~{Math.round(v.mileage / 1.60934).toLocaleString("es-DO")} mi</span>
      </div>
    )
  },
  {
    key: "status",
    header: "Estado",
    sortValue: (v) => v.status,
    cell: (v) => (
      <div className="space-y-1">
        <StatusBadge value={v.status} labels={VEHICLE_STATUS_LABELS} variants={VEHICLE_STATUS_VARIANTS} />
        {v.outExit ? (
          <Link href={`/conduces/${v.outExit.exitId}`} className="block max-w-56 hover:underline" title={`Conduce ${v.outExit.conduceNo}`}>
            <Badge variant={v.outExit.overdue ? "destructive" : "warning"}>{v.outExit.overdue ? "Fuera · atrasado" : "Fuera"}</Badge>
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              {v.outExit.destination}
              {v.outExit.responsible ? ` · ${v.outExit.responsible}` : ""}
              {` · desde ${fmtDateTime(v.outExit.outAt)}`}
            </span>
          </Link>
        ) : null}
      </div>
    )
  },
  {
    key: "stage",
    header: "Etapa",
    hideOnMobile: true,
    sortValue: (v) => v.stage ?? "",
    cell: (v) => (
      <span className={v.stage ? "text-xs font-medium" : "text-xs text-muted-foreground"}>
        {v.stage ? VEHICLE_TRACKING_LABELS[v.stage as keyof typeof VEHICLE_TRACKING_LABELS] ?? v.stage : "Sin etapas"}
      </span>
    )
  },
  {
    key: "list_price",
    header: "Precio lista",
    sortValue: (v) => v.list_price,
    className: "text-right",
    cell: (v) => fmtMoney(v.list_price, v.list_currency)
  }
];

export function InventoryTable({ data, totalCount, status, onlyOut = false, outCount = 0 }: { data: VehicleRow[]; totalCount?: number; status?: string | null; onlyOut?: boolean; outCount?: number }) {
  const router = useRouter();
  // Cada filtro conserva el otro: estado y «Fuera» se combinan.
  const listUrl = (next: { status?: string | null; onlyOut?: boolean }) => {
    const params = new URLSearchParams();
    const nextStatus = next.status === undefined ? status : next.status;
    const nextOnlyOut = next.onlyOut === undefined ? onlyOut : next.onlyOut;
    if (nextStatus) params.set("status", nextStatus);
    if (nextOnlyOut) params.set("fuera", "1");
    const query = params.toString();
    return query ? `/inventory?${query}` : "/inventory";
  };

  return (
    <DataTable
      data={data}
      columns={columns}
      searchKeys={["stock_no", "vin", "make", "model"]}
      searchPlaceholder="Buscar por stock, VIN, marca o modelo…"
      emptyTitle="Sin vehículos"
      emptyDescription="Registra tu primer vehículo para comenzar."
      pageSize={10}
      serverPagination={true}
      totalServerCount={totalCount ?? 0}
      toolbar={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Select value={status ?? "all"} onValueChange={(value) => router.push(listUrl({ status: value === "all" ? null : value }))}>
            <SelectTrigger className="h-9 w-40"><SelectValue placeholder="Estado" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos los estados</SelectItem>
              <SelectItem value="in_transit">En tránsito</SelectItem>
              <SelectItem value="in_stock">En stock</SelectItem>
              <SelectItem value="available">Disponibles</SelectItem>
              <SelectItem value="reserved">Reservados</SelectItem>
              <SelectItem value="in_repair">En taller</SelectItem>
              <SelectItem value="sold">Vendidos</SelectItem>
            </SelectContent>
          </Select>
          <Button
            type="button"
            variant={onlyOut ? "default" : "outline"}
            className="h-9"
            aria-pressed={onlyOut}
            onClick={() => router.push(listUrl({ onlyOut: !onlyOut }))}
          >
            Fuera{outCount > 0 ? ` (${outCount})` : ""}
          </Button>
          <ExportDropdown type="inventory" data={data as never} />
          <Can permission="inventory.import">
            <ImportWizardDialog
              type="inventory"
              importAction={async (fd) => importVehiclesAction(undefined as never, fd)}
            />
          </Can>
          <Can permission="inventory.create">
            <Button asChild>
              <Link href="/inventory/new">
                <Plus />
                Nuevo vehículo
              </Link>
            </Button>
          </Can>
        </div>
      }
    />
  );
}
