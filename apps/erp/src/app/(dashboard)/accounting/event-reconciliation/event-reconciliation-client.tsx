"use client";

import Link from "next/link";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { fmtDate, fmtMoney } from "@/lib/format";
import {
  eventScopeLabel,
  RECONCILIATION_STATUSES,
  RECONCILIATION_STATUS,
  type EventReconciliationRow
} from "@/lib/event-reconciliation";

export type VoidedWithLiveEntry = {
  entryId: string;
  entryNo: number;
  entryDate: string;
  description: string;
  documentType: string;
  documentNo: string;
};

export function EventReconciliationClient({
  rows,
  filters,
  voidedWithLiveEntry
}: {
  rows: EventReconciliationRow[];
  filters: Record<string, string | undefined>;
  voidedWithLiveEntry: VoidedWithLiveEntry[];
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) if (value) query.set(key, value);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Conciliación operativo-contable</h1>
          <p className="text-sm text-muted-foreground">Ventas y cuentas por cobrar frente a los asientos contables.</p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={`/api/accounting/event-reconciliation/csv${query.size ? `?${query.toString()}` : ""}`}>Exportar CSV</Link>
        </Button>
      </div>

      <Card>
        <CardHeader><CardTitle>Filtros</CardTitle></CardHeader>
        <CardContent>
          <form method="get" className="grid gap-3 sm:grid-cols-4">
            <div className="space-y-1"><Label htmlFor="from">Desde</Label><Input id="from" name="from" type="date" defaultValue={filters.from} /></div>
            <div className="space-y-1"><Label htmlFor="to">Hasta</Label><Input id="to" name="to" type="date" defaultValue={filters.to} /></div>
            <div className="space-y-1">
              <Label htmlFor="status">Estado</Label>
              <select id="status" name="status" defaultValue={filters.status ?? ""} className="h-9 w-full rounded-md border bg-background px-2 text-sm">
                <option value="">Todos</option>
                {RECONCILIATION_STATUSES.map((status) => <option key={status} value={status}>{RECONCILIATION_STATUS[status].label}</option>)}
              </select>
            </div>
            <div className="flex items-end"><Button type="submit" size="sm">Aplicar filtros</Button></div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="overflow-x-auto pt-6">
          {rows.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tipo</TableHead><TableHead>Documento</TableHead><TableHead>Fecha</TableHead>
                  <TableHead>Moneda</TableHead><TableHead className="text-right">Esperado</TableHead>
                  <TableHead className="text-right">Contabilizado</TableHead><TableHead className="text-right">Diferencia</TableHead>
                  <TableHead>Estado</TableHead><TableHead>Error</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const status = RECONCILIATION_STATUS[row.reconciliation_status as keyof typeof RECONCILIATION_STATUS];
                  const difference = Math.round((row.expected_amount - row.posted_amount) * 100) / 100;
                  return (
                    <TableRow key={`${row.source_type}-${row.source_id}-${row.event_scope}`}>
                      <TableCell>{eventScopeLabel(row.event_scope)}</TableCell>
                      <TableCell>{row.document_no || (row.entry_no == null ? "—" : `#${row.entry_no}`)}</TableCell>
                      <TableCell>{fmtDate(row.event_date)}</TableCell>
                      <TableCell>{row.currency}</TableCell>
                      <TableCell className="text-right">{fmtMoney(row.expected_amount, row.currency)}</TableCell>
                      <TableCell className="text-right">{fmtMoney(row.posted_amount, row.currency)}</TableCell>
                      <TableCell className="text-right">{fmtMoney(difference, row.currency)}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className={status?.className ?? "bg-gray-100 text-gray-800"}>
                          {status?.label ?? row.reconciliation_status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {row.last_error ? <span title={row.last_error} className="block max-w-56 truncate text-destructive">{row.last_error}</span> : "—"}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : <p className="text-sm text-muted-foreground">No hay operaciones para los filtros elegidos.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Anuladas con asiento vivo</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto pt-2">
          <p className="pb-4 text-sm text-muted-foreground">
            Facturas anuladas cuyo asiento original sigue contabilizado y sin reverso. Solo lectura.
          </p>
          {voidedWithLiveEntry.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tipo</TableHead><TableHead>Documento</TableHead><TableHead>Fecha asiento</TableHead>
                  <TableHead>Asiento</TableHead><TableHead>Descripción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {voidedWithLiveEntry.map((entry) => (
                  <TableRow key={entry.entryId}>
                    <TableCell>{entry.documentType}</TableCell>
                    <TableCell>{entry.documentNo}</TableCell>
                    <TableCell>{fmtDate(entry.entryDate)}</TableCell>
                    <TableCell>#{entry.entryNo}</TableCell>
                    <TableCell><span title={entry.description} className="block max-w-72 truncate">{entry.description}</span></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : <p className="text-sm text-muted-foreground">Ninguna factura anulada conserva un asiento sin revertir.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
