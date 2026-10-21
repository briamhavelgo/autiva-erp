"use client";

import { Button } from "@autiva/ui/components";
import Link from "next/link";
import Image from "next/image";
import { Plus, Car } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { RoleGate } from "@/components/role-gate";
import { ExportDropdown } from "@/components/templates/export-dropdown";
import { ImportWizardDialog } from "@/components/templates/import-wizard-dialog";
import { fmtMoney, VEHICLE_STATUS_LABELS, VEHICLE_STATUS_VARIANTS } from "@/lib/format";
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
        <div className="flex h-10 w-10 items-center justify-center rounded border bg-muted/50 text-muted-foreground shrink-0">
          <Car className="h-5 w-5" />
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
      <StatusBadge value={v.status} labels={VEHICLE_STATUS_LABELS} variants={VEHICLE_STATUS_VARIANTS} />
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

export function InventoryTable({ data, role, totalCount }: { data: VehicleRow[]; role: string; totalCount?: number }) {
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
          <ExportDropdown type="inventory" data={data as never} />
          <RoleGate role={role} module="inventory">
            <ImportWizardDialog
              type="inventory"
              importAction={async (fd) => importVehiclesAction(undefined as never, fd)}
            />
            <Button asChild>
              <Link href="/inventory/new">
                <Plus />
                Nuevo vehículo
              </Link>
            </Button>
          </RoleGate>
        </div>
      }
    />
  );
}
