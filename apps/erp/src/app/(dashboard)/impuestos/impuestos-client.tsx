"use client";

import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@autiva/ui/components";
import { fmtDate } from "@/lib/format";
import { FISCAL_SERIES_STATUS_LABELS, FISCAL_SERIES_STATUS_VARIANTS, type FiscalSeriesView } from "@/lib/fiscal-series";

const FORMATS = [
  { href: "/impuestos/606", code: "606", title: "Compras", description: "Facturas de proveedor y el archivo mensual de compras." },
  { href: "/impuestos/607", code: "607", title: "Ventas", description: "Comprobantes de venta del mes." },
  { href: "/impuestos/608", code: "608", title: "Anulados", description: "Comprobantes fiscales anulados." },
  { href: "/impuestos/609", code: "609", title: "Pagos al exterior", description: "Pagos a proveedores del exterior." },
  { href: "/impuestos/declaraciones", code: "IT-1 / IR-17", title: "Declaraciones", description: "Resumen para las declaraciones IT-1 e IR-17." }
] as const;

const sequenceColumns: Column<FiscalSeriesView>[] = [
  { key: "ncf_type", header: "Tipo", cell: (s) => <span className="font-mono">{s.ncfType}</span> },
  { key: "prefix", header: "Prefijo", cell: (s) => <span className="font-mono">{s.prefix}</span> },
  { key: "next", header: "Siguiente", className: "text-right", cell: (s) => <span className="font-mono">{s.next}</span> },
  { key: "remaining", header: "Quedan", className: "text-right", sortValue: (s) => s.remaining ?? Number.MAX_SAFE_INTEGER, cell: (s) => (s.remaining === null ? "-" : s.remaining.toLocaleString("es-DO")) },
  { key: "expires", header: "Vence", sortValue: (s) => s.expiresAt ?? "9999-12-31", cell: (s) => (s.expiresAt ? fmtDate(s.expiresAt) : "-") },
  {
    key: "status",
    header: "Estado",
    sortValue: (s) => s.status,
    cell: (s) => <StatusBadge value={s.status} labels={FISCAL_SERIES_STATUS_LABELS} variants={FISCAL_SERIES_STATUS_VARIANTS} />
  }
];

export function ImpuestosClient({ sequences }: { sequences: FiscalSeriesView[] }) {
  return (
    <div className="space-y-6">
      <section className="rounded-lg border border-warning/30 bg-warning/5 p-4">
        <h2 className="text-sm font-semibold">Formatos DGII</h2>
        <p className="mt-1 text-xs text-muted-foreground">
          El ERP prepara los TXT 606 (compras), 607 (ventas), 608 (anulados) y 609 (pagos al exterior), y el resumen de declaraciones IT-1/IR-17, para validarlos con la herramienta DGII y presentarlos en la OFV. La emisión e-CF se habilita por concesionario al registrar su certificado DGII en Configuración.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FORMATS.map((format) => (
            <Link
              key={format.href}
              href={format.href}
              className="rounded-lg border bg-background p-3 transition-colors hover:border-primary/50 hover:bg-accent/40"
            >
              <p className="font-mono text-xs text-muted-foreground">{format.code}</p>
              <p className="text-sm font-medium">{format.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{format.description}</p>
            </Link>
          ))}
        </div>
      </section>

      <section>
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Serie fiscal</h2>
          <Button asChild variant="outline" size="sm"><Link href="/impuestos/serie-fiscal">Administrar serie fiscal</Link></Button>
        </div>
        <p className="mb-3 text-xs text-muted-foreground">
          Secuencias de comprobantes tradicionales y el siguiente número que se asignará. El e-CF se habilita por concesionario en Configuración.
        </p>
        <DataTable data={sequences} columns={sequenceColumns} emptyTitle="Sin secuencias NCF" pageSize={10} />
      </section>
    </div>
  );
}
