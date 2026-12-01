"use client";

import Link from "next/link";
import { DataTable, type Column } from "@/components/data-table";
import { StatusBadge } from "@/components/status-badge";

export interface SequenceRow {
  ncf_type: string;
  prefix: string;
  next: string;
  enabled: boolean;
}

const FORMATS = [
  { href: "/impuestos/606", code: "606", title: "Compras", description: "Facturas de proveedor y el archivo mensual de compras." },
  { href: "/impuestos/607", code: "607", title: "Ventas", description: "Comprobantes de venta del mes." },
  { href: "/impuestos/608", code: "608", title: "Anulados", description: "Comprobantes fiscales anulados." },
  { href: "/impuestos/609", code: "609", title: "Pagos al exterior", description: "Pagos a proveedores del exterior." },
  { href: "/impuestos/declaraciones", code: "IT-1 / IR-17", title: "Declaraciones", description: "Resumen para las declaraciones IT-1 e IR-17." }
] as const;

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

export function ImpuestosClient({ sequences }: { sequences: SequenceRow[] }) {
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
        <h2 className="mb-1 text-sm font-semibold">Serie fiscal</h2>
        <p className="mb-3 text-xs text-muted-foreground">
          Secuencias de comprobantes tradicionales y el siguiente número que se asignará. El e-CF se habilita por concesionario en Configuración.
        </p>
        <DataTable data={sequences} columns={sequenceColumns} emptyTitle="Sin secuencias NCF" pageSize={10} />
      </section>
    </div>
  );
}
