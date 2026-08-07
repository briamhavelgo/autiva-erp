"use client";

import { Button } from "@autiva/ui/components";
import Link from "next/link";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { RoleGate } from "@/components/role-gate";
import { fmtMoney, VEHICLE_STATUS_LABELS, VEHICLE_STATUS_VARIANTS } from "@/lib/format";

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
  list_price: number;
  list_currency: string;
}

const columns: Column<VehicleRow>[] = [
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
    cell: (v) => `${v.mileage.toLocaleString("es-DO")} km`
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
        <RoleGate role={role} module="inventory">
          <Button asChild>
            <Link href="/inventory/new">
              <Plus />
              Nuevo vehículo
            </Link>
          </Button>
        </RoleGate>
      }
    />
  );
}
