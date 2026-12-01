"use client";

import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { fmtMoney, fmtDate } from "@/lib/format";

export interface InvoiceRow {
  id: string;
  invoice_no: string;
  ncf: string;
  customer_name: string | null;
  issue_date: string;
  total: number;
  currency: string;
  status: string;
}

const invoiceColumns: Column<InvoiceRow>[] = [
  { key: "invoice_no", header: "Factura", sortValue: (i) => i.invoice_no, cell: (i) => <Link href={`/invoices/${i.id}`} className="font-medium underline-offset-4 hover:underline">{i.invoice_no}</Link> },
  { key: "ncf", header: "NCF", cell: (i) => <span className="font-mono text-xs">{i.ncf}</span> },
  { key: "customer_name", header: "Cliente", sortValue: (i) => i.customer_name ?? "", cell: (i) => i.customer_name ?? "-" },
  { key: "issue_date", header: "Fecha", sortValue: (i) => i.issue_date, cell: (i) => fmtDate(i.issue_date) },
  { key: "total", header: "Total", className: "text-right", sortValue: (i) => i.total, cell: (i) => fmtMoney(i.total, i.currency) },
  {
    key: "status",
    header: "Estado",
    sortValue: (i) => i.status,
    cell: (i) => (
      <StatusBadge
        value={i.status}
        variants={{ emitted: "success", cancelled: "destructive" }}
        labels={{ emitted: "Emitida", cancelled: "Cancelada" }}
        fallback="outline"
      />
    )
  }
];

export function FacturacionClient({ invoices, canOpenSales }: { invoices: InvoiceRow[]; canOpenSales: boolean }) {
  return (
    <div className="space-y-6">
      <section className="rounded-lg border bg-muted/30 p-4">
        <h2 className="text-sm font-semibold">Cómo se crea una factura</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          La factura de venta se emite desde una orden de venta confirmada. Desde el detalle de cada factura se gestionan, cuando aplican, sus notas de ajuste y su anulación.
          {canOpenSales ? null : " Pide a ventas que emita la factura de la orden."}
        </p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
          {canOpenSales ? (
            <Link href="/sales" className="text-primary underline-offset-4 hover:underline">Ir a Ventas para emitir una factura</Link>
          ) : null}
          <Link href="/impuestos" className="text-primary underline-offset-4 hover:underline">Formatos DGII y serie fiscal (Impuestos)</Link>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold">Facturas emitidas</h2>
        <DataTable
          data={invoices}
          columns={invoiceColumns}
          searchKeys={["invoice_no", "ncf", "customer_name"]}
          searchPlaceholder="Buscar factura, NCF o cliente…"
          emptyTitle="Sin facturas"
          emptyDescription="Emite una factura desde una orden de venta confirmada."
          pageSize={10}
        />
      </section>
    </div>
  );
}
