"use client";

import { Button } from "@autiva/ui/components";
import Link from "next/link";
import { Plus } from "lucide-react";
import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { RoleGate } from "@/components/role-gate";
import { fmtMoney, fmtDate, ORDER_STATUS_LABELS, ORDER_STATUS_VARIANTS } from "@/lib/format";

export interface OrderRow {
  id: string;
  order_no: string;
  status: string;
  sale_price: number;
  subtotal: number;
  itbis: number;
  total: number;
  sale_currency: string;
  sale_date: string | null;
  customer_name: string | null;
  vehicle_label: string;
}

const columns: Column<OrderRow>[] = [
  {
    key: "order_no",
    header: "Orden",
    sortValue: (o) => o.order_no,
    cell: (o) => (
      <Link href={`/sales/${o.id}`} className="font-medium text-brand hover:underline">
        {o.order_no}
      </Link>
    )
  },
  {
    key: "customer_name",
    header: "Cliente",
    sortValue: (o) => o.customer_name ?? "",
    cell: (o) => o.customer_name ?? "-"
  },
  {
    key: "vehicle_label",
    header: "Vehículo",
    sortValue: (o) => o.vehicle_label,
    cell: (o) => o.vehicle_label
  },
  {
    key: "sale_date",
    header: "Fecha",
    sortValue: (o) => o.sale_date ?? "",
    cell: (o) => fmtDate(o.sale_date)
  },
  {
    key: "subtotal",
    header: "Subtotal",
    sortValue: (o) => o.subtotal,
    className: "text-right",
    hideOnMobile: true,
    cell: (o) => fmtMoney(o.subtotal || Math.round((o.sale_price / 1.18) * 100) / 100, o.sale_currency)
  },
  {
    key: "itbis",
    header: "ITBIS",
    sortValue: (o) => o.itbis,
    className: "text-right",
    hideOnMobile: true,
    cell: (o) => fmtMoney(o.itbis || Math.round((o.sale_price / 1.18 * 0.18) * 100) / 100, o.sale_currency)
  },
  {
    key: "total",
    header: "Total",
    sortValue: (o) => o.total,
    className: "text-right",
    cell: (o) => <span className="font-semibold">{fmtMoney(o.total || o.sale_price, o.sale_currency)}</span>
  },
  {
    key: "status",
    header: "Estado",
    sortValue: (o) => o.status,
    cell: (o) => (
      <StatusBadge value={o.status} labels={ORDER_STATUS_LABELS} variants={ORDER_STATUS_VARIANTS} />
    )
  }
];

export function SalesTable({ data, role, totalCount }: { data: OrderRow[]; role: string; totalCount?: number }) {
  return (
    <DataTable
      data={data}
      columns={columns}
      searchKeys={["order_no", "customer_name", "vehicle_label", "status"]}
      searchPlaceholder="Buscar por orden, cliente, vehículo o estado…"
      emptyTitle="Sin órdenes de venta"
      emptyDescription="Crea tu primera orden de venta."
      pageSize={10}
      serverPagination={true}
      totalServerCount={totalCount ?? 0}
      toolbar={
        <RoleGate role={role} module="sales">
          <Button asChild>
            <Link href="/sales/new">
              <Plus />
              Nueva orden
            </Link>
          </Button>
        </RoleGate>
      }
    />
  );
}
