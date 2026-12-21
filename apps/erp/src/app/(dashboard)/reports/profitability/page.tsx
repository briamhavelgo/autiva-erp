import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { fmtDate, fmtMoney, VEHICLE_SOURCE_LABELS } from "@/lib/format";
import { fetchProfitabilityReport } from "@/lib/profitability-report";

function scalar(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default async function ProfitabilityReportPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("finance.view")) notFound();
  const dealerId = session.profile.dealer_id!;
  const params = await searchParams;
  const kind = scalar(params.kind);
  const status = scalar(params.status);
  const origin = scalar(params.origin);
  const currency = scalar(params.currency);
  const filters = {
    from: scalar(params.from) || undefined,
    to: scalar(params.to) || undefined,
    kind: kind && kind !== "all" ? kind : undefined,
    status: status && status !== "all" ? status : undefined,
    vin: scalar(params.vin) || undefined,
    seller: scalar(params.seller) || undefined,
    origin: origin && origin !== "all" ? origin : undefined,
    currency: currency && currency !== "all" ? currency : undefined
  };
  const supabase = await createSupabaseServerClient();
  const rows = await fetchProfitabilityReport(supabase, dealerId, filters);
  const query = new URLSearchParams(Object.entries(filters).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();

  return (
    <div className="space-y-6">
      <PageHeader title="Rentabilidad histórica" description="Margen congelado por VIN con costo validado o pendiente" />

      <Card>
        <CardHeader><CardTitle>Filtros</CardTitle></CardHeader>
        <CardContent>
          <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="space-y-1">
              <Label htmlFor="from">Desde</Label>
              <Input id="from" name="from" type="date" defaultValue={filters.from} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="to">Hasta</Label>
              <Input id="to" name="to" type="date" defaultValue={filters.to} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="kind">Tipo</Label>
              <Select name="kind" defaultValue={filters.kind ?? "all"}>
                <SelectTrigger id="kind"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="own">Unidad propia</SelectItem>
                  <SelectItem value="consignment">Consignación</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="status">Costo</Label>
              <Select name="status" defaultValue={filters.status ?? "all"}>
                <SelectTrigger id="status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  <SelectItem value="validated">Validado</SelectItem>
                  <SelectItem value="pending">Pendiente</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="vin">VIN</Label>
              <Input id="vin" name="vin" defaultValue={filters.vin} placeholder="Contiene…" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="seller">Vendedor</Label>
              <Input id="seller" name="seller" defaultValue={filters.seller} placeholder="Nombre…" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="origin">Origen</Label>
              <Select name="origin" defaultValue={filters.origin ?? "all"}>
                <SelectTrigger id="origin"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {Object.entries(VEHICLE_SOURCE_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="currency">Moneda</Label>
              <Select name="currency" defaultValue={filters.currency ?? "all"}>
                <SelectTrigger id="currency"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todas</SelectItem>
                  <SelectItem value="DOP">DOP</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit" size="sm">Filtrar</Button>
              <Button asChild size="sm" variant="outline">
                <Link href={`/api/reports/profitability${query ? `?${query}` : ""}`}>Exportar CSV</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Ventas ({rows.length})</CardTitle></CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Factura</TableHead>
                  <TableHead>VIN</TableHead>
                  <TableHead>Vendedor</TableHead>
                  <TableHead>Origen</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead className="text-right">Ingreso DOP</TableHead>
                  <TableHead className="text-right">Costo DOP</TableHead>
                  <TableHead className="text-right">Margen DOP</TableHead>
                  <TableHead className="text-right">Comisión DOP</TableHead>
                  <TableHead className="text-right">Propietario DOP</TableHead>
                  <TableHead className="text-right">Ajustes</TableHead>
                  <TableHead className="text-right">Margen ajustado</TableHead>
                  <TableHead>Asiento</TableHead>
                  <TableHead>Costo</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{fmtDate(row.recognized_at)}</TableCell>
                    <TableCell>
                      <Link className="underline underline-offset-2" href={`/invoices/${row.invoice_id}`}>{row.invoice_no}</Link>
                      <span className="block text-xs text-muted-foreground">{row.order_no}</span>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{row.vin}<span className="block text-muted-foreground">{row.make} {row.model}</span></TableCell>
                    <TableCell>{row.seller ?? "—"}</TableCell>
                    <TableCell>{(VEHICLE_SOURCE_LABELS[row.origin] ?? row.origin) || "—"}</TableCell>
                    <TableCell>{row.sale_kind === "consignment" ? "Consignación" : "Propia"}</TableCell>
                    <TableCell className="text-right">{row.revenue_amount == null ? "—" : fmtMoney(row.revenue_amount, "DOP")}</TableCell>
                    <TableCell className="text-right">{row.cost_amount == null ? "—" : fmtMoney(row.cost_amount, "DOP")}</TableCell>
                    <TableCell className="text-right">{row.margin_amount == null ? "—" : fmtMoney(row.margin_amount, "DOP")}</TableCell>
                    <TableCell className="text-right">{row.commission_amount == null ? "—" : fmtMoney(row.commission_amount, "DOP")}</TableCell>
                    <TableCell className="text-right">{row.owner_amount == null ? "—" : fmtMoney(row.owner_amount, "DOP")}</TableCell>
                    <TableCell className="text-right">{row.adjustment_amount ? fmtMoney(row.adjustment_amount, "DOP") : "—"}</TableCell>
                    <TableCell className="text-right font-medium">{row.adjusted_margin == null ? "Pendiente" : fmtMoney(row.adjusted_margin, "DOP")}</TableCell>
                    <TableCell>{row.journal_entry_no == null ? "-" : `#${row.journal_entry_no}`}</TableCell>
                    <TableCell>
                      <Badge variant={row.cost_status === "validated" ? "default" : "outline"}>
                        {row.cost_status === "validated" ? "Validado" : "Pendiente"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {rows.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Sin ventas para los filtros seleccionados.</p> : null}
          <p className="mt-3 text-xs text-muted-foreground">
            El margen se congela al emitir la factura. Si falta un componente de costo obligatorio, queda pendiente y no se suma a totales definitivos. Histórico anterior a esta política no se recalcula.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
