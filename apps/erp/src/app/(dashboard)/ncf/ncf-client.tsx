"use client";

import { Button } from "@autiva/ui/components";
import Link from "next/link";
import { Download } from "lucide-react";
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

export interface SequenceRow {
  ncf_type: string;
  prefix: string;
  next: string;
  enabled: boolean;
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

const sequenceColumns: Column<SequenceRow>[] = [
  { key: "ncf_type", header: "Tipo", cell: (s) => <span className="font-mono">{s.ncf_type}</span> },
  { key: "prefix", header: "Prefijo", cell: (s) => <span className="font-mono">{s.prefix}</span> },
  { key: "next", header: "Siguiente", className: "text-right", cell: (s) => <span className="font-mono">{s.next}</span> },
  {
    key: "enabled",
    header: "Estado",
    sortValue: (s) => String(s.enabled),
    cell: (s) => (
      <StatusBadge value={s.enabled ? "Habilitada" : "Deshabilitada"} variants={{ Habilitada: "success", Deshabilitada: "outline" }} />
    )
  }
];

export function NcfClient({ invoices, sequences }: { invoices: InvoiceRow[]; sequences: SequenceRow[] }) {
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-brand/30 bg-brand/5 p-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold">Exportar formato 606 (ventas)</h2>
            <p className="text-xs text-muted-foreground">
              Plano para el envío e-CF a la DGII. El 607 (compras) se agrega cuando existan compras facturadas.
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <a href={`/api/ncf/export606?from=${monthAgo}&to=${today}`}>
                <Download /> Último mes
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={`/api/ncf/export606?to=${today}`}>
                <Download /> Todo
              </a>
            </Button>
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold">Secuencias NCF</h2>
        <DataTable
          data={sequences}
          columns={sequenceColumns}
          emptyTitle="Sin secuencias NCF"
          pageSize={10}
        />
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
