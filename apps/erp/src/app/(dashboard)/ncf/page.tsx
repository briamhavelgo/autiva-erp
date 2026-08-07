import { requireActiveDealer } from "@eltanque/auth";
import { createSupabaseServerClient } from "@eltanque/database";
import { Badge, Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@eltanque/ui/components";
import { Download } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-header";
import { fmtMoney, fmtDate } from "@/lib/format";

export default async function NcfPage() {
  await requireActiveDealer();
  const supabase = await createSupabaseServerClient();

  const [{ data: invoices }, { data: sequences }] = await Promise.all([
    supabase.from("invoices").select("*").order("issue_date", { ascending: false }).limit(100),
    supabase.from("ncf_sequences").select("ncf_type, prefix, current, enabled, branch_id").order("ncf_type")
  ]);

  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);

  return (
    <div className="space-y-8">
      <PageHeader title="NCF / Facturación" description="Secuencias DGII B01, B02, B14, B15 y formatos 606/607" />

      <section className="rounded-lg border p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold">Exportar formato 606 (ventas)</h2>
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
        <p className="text-xs text-muted-foreground">
          Descarga plana para el envío e-CF a la DGII (MVP). El 607 (compras) se agrega igual cuando existan compras facturadas.
        </p>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold">Secuencias NCF</h2>
        <Table className="max-w-2xl">
          <TableHeader>
            <TableRow>
              <TableHead>Tipo</TableHead>
              <TableHead>Prefijo</TableHead>
              <TableHead className="text-right">Siguiente</TableHead>
              <TableHead>Estado</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sequences?.map((s) => (
              <TableRow key={`${s.ncf_type}-${s.prefix}`}>
                <TableCell className="font-mono">{s.ncf_type}</TableCell>
                <TableCell className="font-mono">{s.prefix}</TableCell>
                <TableCell className="text-right font-mono">
                  {s.prefix}{String(s.current + 1).padStart(8, "0")}
                </TableCell>
                <TableCell>
                  <Badge variant={s.enabled ? "success" : "outline"}>{s.enabled ? "Habilitada" : "Deshabilitada"}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold">Facturas emitidas</h2>
        {!invoices?.length ? (
          <EmptyState title="Sin facturas" description="Emite una factura desde una orden de venta confirmada." />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Factura</TableHead>
                <TableHead>NCF</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Fecha</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((inv) => (
                <TableRow key={inv.id}>
                  <TableCell className="font-medium">{inv.invoice_no}</TableCell>
                  <TableCell className="font-mono text-xs">{inv.ncf}</TableCell>
                  <TableCell>{inv.customer_name}</TableCell>
                  <TableCell>{fmtDate(inv.issue_date)}</TableCell>
                  <TableCell className="text-right">{fmtMoney(inv.total, inv.currency)}</TableCell>
                  <TableCell>
                    <Badge variant={inv.status === "emitted" ? "success" : "destructive"}>{inv.status}</Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
