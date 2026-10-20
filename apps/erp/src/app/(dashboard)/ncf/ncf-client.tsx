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
  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-warning/30 bg-warning/5 p-4">
        <h2 className="text-sm font-semibold">Reportes DGII</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          El ERP prepara los TXT 606 (compras), 607 (ventas), 608 (anulados) y 609 (pagos al exterior), y el resumen de declaraciones IT-1/IR-17, para validarlos con la herramienta DGII y presentarlos en la OFV. La emisión e-CF se habilita por concesionario al registrar su certificado DGII en Configuración.
        </p>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
          <Link href="/ncf/606" className="text-primary underline-offset-4 hover:underline">
            Preparar el formato 606 de compras
          </Link>
          <Link href="/ncf/607" className="text-primary underline-offset-4 hover:underline">
            Preparar el formato 607 de ventas
          </Link>
          <Link href="/ncf/608" className="text-primary underline-offset-4 hover:underline">
            Preparar el formato 608 de anulados
          </Link>
          <Link href="/ncf/609" className="text-primary underline-offset-4 hover:underline">
            Preparar el formato 609 de pagos al exterior
          </Link>
          <Link href="/ncf/declaraciones" className="text-primary underline-offset-4 hover:underline">
            Resumen IT-1 / IR-17
          </Link>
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
