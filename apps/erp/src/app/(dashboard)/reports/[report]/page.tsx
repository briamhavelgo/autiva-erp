import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { canViewModule } from "@/lib/permissions";
import { CONSIGNMENT_STATUS_LABELS, fmtDate, fmtDateTime, fmtMoney, VEHICLE_STATUS_LABELS } from "@/lib/format";
import {
  buildReportExportHref,
  fetchConsignmentsReport,
  fetchCostOfSalesReport,
  fetchOwnInventoryReport,
  fetchReceivablesAgingReport,
  fetchReceivablesByClientReport,
  fetchReceivablesCustomerOptions,
  fetchReceivablesReceiptsReport,
  fetchReceivablesReport,
  fetchReceivablesStatementReport,
  fetchSalesReport,
  fetchVehicleHistoryReport,
  OPERATIONAL_REPORTS,
  parseReportFilters,
  type OperationalReport
} from "@/lib/operational-reports";

type StatusOption = [value: string, label: string];
type DisplayRow = { id: string; cells: ReactNode[] };

const STATUS_OPTIONS: Record<OperationalReport, StatusOption[]> = {
  sales: [["emitted", "Emitida"], ["cancelled", "Cancelada"]],
  receivables: [["active", "Activa"], ["defaulted", "Vencida"], ["paid", "Pagada"], ["cancelled", "Cerrada"]],
  "receivables-aging": [],
  "receivables-statement": [],
  "receivables-receipts": [["active", "Activo"], ["voided", "Anulado"]],
  "receivables-by-client": [["active", "Activa"], ["defaulted", "Vencida"], ["paid", "Pagada"], ["cancelled", "Cerrada"]],
  inventory: Object.entries(VEHICLE_STATUS_LABELS),
  consignments: Object.entries(CONSIGNMENT_STATUS_LABELS),
  "cost-of-sales": [["validated", "Validado"], ["pending", "Pendiente"]],
  "vehicle-history": []
};

const TEXT_FILTERS: Partial<Record<OperationalReport, Array<{ key: "ncf" | "customer" | "vin" | "owner"; label: string }>>> = {
  sales: [{ key: "ncf", label: "NCF" }, { key: "customer", label: "Cliente" }],
  receivables: [{ key: "customer", label: "Cliente" }],
  inventory: [{ key: "vin", label: "VIN" }],
  consignments: [{ key: "owner", label: "Propietario" }, { key: "vin", label: "VIN" }],
  "cost-of-sales": [{ key: "vin", label: "VIN" }],
  "vehicle-history": [{ key: "vin", label: "VIN" }]
};

const CUSTOMER_FILTER_REPORTS = new Set<OperationalReport>([
  "receivables-aging", "receivables-statement", "receivables-receipts", "receivables-by-client"
]);
const CURRENCY_FILTER_REPORTS = new Set<OperationalReport>([
  "receivables", "receivables-aging", "receivables-statement", "receivables-receipts", "receivables-by-client"
]);

function money(amount: number | null, currency: string | null) {
  if (amount == null) return "—";
  return currency ? fmtMoney(amount, currency) : amount.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default async function OperationalReportPage({
  params,
  searchParams
}: {
  params: Promise<{ report: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireActiveDealer();
  const { report: segment } = await params;
  if (!Object.hasOwn(OPERATIONAL_REPORTS, segment)) notFound();

  const report = segment as OperationalReport;
  const config = OPERATIONAL_REPORTS[report];
  if (!canViewModule(session.profile.role, config.module)) notFound();

  const filters = parseReportFilters(await searchParams);
  const exportHref = buildReportExportHref(`/api/reports/${report}`, filters);
  const noVinHistory = report === "vehicle-history" && !filters.vin;
  const showDateRange = report !== "receivables-aging" && report !== "receivables-statement";
  let customerOptions: Array<{ id: string; full_name: string }> = [];
  let headers: string[] = noVinHistory ? ["Fecha", "Tipo de evento", "Referencia", "Descripción", "Estado", "Actor", "Importe", "Moneda"] : [];
  let rows: DisplayRow[] = [];

  if (!noVinHistory) {
    const supabase = await createSupabaseServerClient();
    if (CUSTOMER_FILTER_REPORTS.has(report)) {
      customerOptions = await fetchReceivablesCustomerOptions(supabase, session.profile.dealer_id!);
    }
    switch (report) {
    case "sales": {
      const data = await fetchSalesReport(supabase, session.profile.dealer_id!, filters);
      headers = ["Fecha", "NCF", "Factura", "Orden", "VIN", "Cliente", "Origen", "Modalidad", "Vendedor", "Moneda", "Neto", "Cargos", "ITBIS", "Total", "Estado"];
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDate(row.issue_date), row.ncf,
        <Link className="underline underline-offset-2" href={`/invoices/${row.id}`} key="invoice">{row.invoice_no}</Link>,
        row.order_no, row.vin, row.customer, row.origin, row.modality, row.seller ?? "—", row.currency,
        money(row.net_amount, row.currency), money(row.charges_amount, row.currency), money(row.itbis_amount, row.currency),
        money(row.total_amount, row.currency), row.status === "emitted" ? "Emitida" : row.status === "cancelled" ? "Cancelada" : row.status
      ] }));
      break;
    }
    case "receivables": {
      const data = await fetchReceivablesReport(supabase, session.profile.dealer_id!, filters);
      headers = ["Cliente", "Factura", "Deudor", "Fecha", "Vencimiento", "Moneda", "Total", "Aplicado", "Saldo", "Días de mora"];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.customer, row.invoice_no, row.debtor, fmtDate(row.start_date), fmtDate(row.due_date), row.currency,
        money(row.total_amount, row.currency), money(row.applied_amount, row.currency), money(row.balance_amount, row.currency), row.days_overdue
      ] }));
      break;
    }
    case "receivables-aging": {
      const data = await fetchReceivablesAgingReport(supabase, session.profile.dealer_id!, filters);
      headers = ["Cliente", "Moneda", "0-30 días", "31-60 días", "61-90 días", "Más de 90 días", "Total"];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.customer, row.currency, money(row.age_0_30, row.currency), money(row.age_31_60, row.currency),
        money(row.age_61_90, row.currency), money(row.age_over_90, row.currency), money(row.balance_amount, row.currency)
      ] }));
      break;
    }
    case "receivables-statement": {
      headers = ["Fecha", "Tipo", "Cliente", "Factura", "CxC", "Vencimiento", "Método", "Moneda", "Importe", "Débito", "Crédito", "Saldo", "Estado", "Aplicación"];
      if (!filters.customerId) break;
      const data = await fetchReceivablesStatementReport(supabase, session.profile.dealer_id!, filters);
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDate(row.date), row.type === "receivable" ? "Factura / CxC" : row.type === "maturity" ? "Vencimiento" : row.type === "advance" ? "Anticipo" : "Cobro / recibo",
        row.customer, row.invoice_no,
        <Link className="underline underline-offset-2" href={`/finance/receivables/${row.receivable_id}`} key="receivable">CxC · {row.receivable_id.slice(0, 8)}</Link>,
        fmtDate(row.due_date), row.method || "—", row.currency, money(row.amount, row.currency), money(row.debit_amount, row.currency),
        money(row.credit_amount, row.currency), money(row.balance_amount, row.currency), row.status, row.application
      ] }));
      break;
    }
    case "receivables-receipts": {
      const data = await fetchReceivablesReceiptsReport(supabase, session.profile.dealer_id!, filters);
      headers = ["Fecha", "Cliente", "Factura", "CxC", "Método", "Moneda", "Importe", "ITBIS retenido", "Estado", "Aplicación"];
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDate(row.date), row.customer, row.invoice_no,
        row.receivable_id ? <Link className="underline underline-offset-2" href={`/finance/receivables/${row.receivable_id}`} key="receivable">CxC · {row.receivable_id.slice(0, 8)}</Link> : "—",
        row.method, row.currency, money(row.amount, row.currency), money(row.itbis_retained, row.currency),
        row.status === "active" ? "Activo" : "Anulado", row.application
      ] }));
      break;
    }
    case "receivables-by-client": {
      const data = await fetchReceivablesByClientReport(supabase, session.profile.dealer_id!, filters);
      headers = ["Cliente", "Moneda", "Total", "Aplicado", "Saldo", "Documentos"];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.customer, row.currency, money(row.total_amount, row.currency), money(row.applied_amount, row.currency),
        money(row.balance_amount, row.currency), row.document_count
      ] }));
      break;
    }
    case "inventory": {
      const data = await fetchOwnInventoryReport(supabase, createSupabaseAdminClient(), session.profile.dealer_id!, filters);
      headers = ["VIN", "Stock", "Marca", "Modelo", "Origen", "Fecha de ingreso", "Ubicación", "Estado", "Moneda", "Compra (referencia)", "Costo validado DOP", "Validación", "Sucursal"];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.vin, row.stock_no, row.make, row.model, row.source, fmtDate(row.entered_at), row.location,
        VEHICLE_STATUS_LABELS[row.status] ?? row.status, row.currency, money(row.reference_purchase_price, row.currency),
        money(row.validated_cost_amount, "DOP"), row.cost_status === "validated" ? "Validado" : "Pendiente", row.branch
      ] }));
      break;
    }
    case "consignments": {
      const data = await fetchConsignmentsReport(supabase, session.profile.dealer_id!, filters);
      headers = ["VIN", "Propietario", "Recepción", "Valor pactado", "Moneda pactada", "Precio", "Moneda precio", "Comisión", "Estado", "Saldo propietario"];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.vin, row.owner, fmtDate(row.received_at), money(row.agreed_amount, row.currency), row.currency,
        money(row.price_amount, row.price_currency), row.price_currency, row.commission_amount ?? "—",
        CONSIGNMENT_STATUS_LABELS[row.status] ?? row.status, "—"
      ] }));
      break;
    }
    case "cost-of-sales": {
      const data = await fetchCostOfSalesReport(supabase, session.profile.dealer_id!, filters);
      headers = ["VIN", "Factura", "Orden", "Fecha", "Tipo", "Costo DOP", "Estado del costo", "Versión de política", "Margen DOP"];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.vin, row.invoice_no, row.order_no, fmtDate(row.recognized_at),
        row.sale_kind === "consignment" ? "Consignación" : "Propia",
        row.cost_amount === null ? "Pendiente" : money(row.cost_amount, "DOP"),
        row.cost_status === "validated" ? "Validado" : "Pendiente", row.cost_policy_version,
        money(row.margin_amount, "DOP")
      ] }));
      break;
    }
    case "vehicle-history": {
      const data = await fetchVehicleHistoryReport(supabase, createSupabaseAdminClient(), session.profile.dealer_id!, filters);
      headers = ["Fecha", "Tipo de evento", "Referencia", "Descripción", "Estado", "Actor", "Importe", "Moneda"];
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDateTime(row.occurred_at), row.type, row.reference, row.description ?? "—", row.status ?? "—", row.actor ?? "—",
        money(row.amount, row.currency), row.currency ?? "—"
      ] }));
      break;
    }
    }
  }

  const textFilters = TEXT_FILTERS[report] ?? [];
  const statusOptions = STATUS_OPTIONS[report];
  const selectedStatus = filters.status && statusOptions.some(([value]) => value === filters.status) ? filters.status : "all";

  return (
    <div className="space-y-6">
      <PageHeader title={config.title} description={config.description} />

      <Card>
        <CardHeader><CardTitle>Filtros</CardTitle></CardHeader>
        <CardContent>
          <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {showDateRange ? <>
              <div className="space-y-1">
                <Label htmlFor="from">Desde</Label>
                <Input id="from" name="from" type="date" defaultValue={filters.from} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="to">Hasta</Label>
                <Input id="to" name="to" type="date" defaultValue={filters.to} />
              </div>
            </> : null}
            {report === "receivables-aging" ? (
              <div className="space-y-1">
                <Label htmlFor="asOf">Fecha de corte</Label>
                <Input id="asOf" name="asOf" type="date" defaultValue={filters.asOf ?? new Date().toISOString().slice(0, 10)} />
              </div>
            ) : null}
            {CUSTOMER_FILTER_REPORTS.has(report) ? (
              <div className="space-y-1">
                <Label htmlFor="customerId">Cliente{report === "receivables-statement" ? " *" : ""}</Label>
                <Select name="customerId" defaultValue={filters.customerId ?? "all"} required={report === "receivables-statement"}>
                  <SelectTrigger id="customerId"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{report === "receivables-statement" ? "Selecciona un cliente" : "Todos los clientes"}</SelectItem>
                    {customerOptions.map((customer) => <SelectItem key={customer.id} value={customer.id}>{customer.full_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {CURRENCY_FILTER_REPORTS.has(report) ? (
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
            ) : null}
            {statusOptions.length ? (
              <div className="space-y-1">
                <Label htmlFor="status">Estado</Label>
                <Select name="status" defaultValue={selectedStatus}>
                  <SelectTrigger id="status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    {statusOptions.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {textFilters.map((field) => (
              <div className="space-y-1" key={field.key}>
                <Label htmlFor={field.key}>{field.label}</Label>
                <Input id={field.key} name={field.key} defaultValue={filters[field.key]} placeholder="Contiene…" />
              </div>
            ))}
            <div className="flex items-end gap-2">
              <Button type="submit" size="sm">Filtrar</Button>
              {report === "receivables-statement" && !filters.customerId ? (
                <Button size="sm" variant="outline" disabled>Selecciona un cliente</Button>
              ) : (
                <Button asChild size="sm" variant="outline"><Link href={exportHref}>Exportar CSV</Link></Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Resultados ({rows.length})</CardTitle></CardHeader>
        <CardContent>
          <Table scrollRegionLabel={`Tabla de ${config.title}`} className="min-w-max">
            <TableHeader>
              <TableRow>{headers.map((header) => <TableHead key={header}>{header}</TableHead>)}</TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  {row.cells.map((cell, index) => <TableCell key={`${row.id}-${index}`}>{cell}</TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {noVinHistory ? <p className="mt-3 text-sm text-muted-foreground">Indica el VIN completo para consultar el historial.</p> : null}
          {report === "receivables-statement" && !filters.customerId ? <p className="mt-3 text-sm text-muted-foreground">Selecciona un cliente para consultar su estado de cuenta.</p> : null}
          {!noVinHistory && rows.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Sin resultados para los filtros seleccionados.</p> : null}
          {report === "sales" ? <p className="mt-3 text-xs text-muted-foreground">El desglose de cargos solo se muestra cuando quedó guardado en la factura.</p> : null}
          {report === "inventory" ? <p className="mt-3 text-xs text-muted-foreground">El precio de compra es solo una referencia; el costo usa componentes capitalizados y validados. Los costos abiertos quedan pendientes.</p> : null}
          {report === "consignments" ? <p className="mt-3 text-xs text-muted-foreground">El saldo del propietario se deja sin determinar porque no hay un saldo de liquidación persistido en esta fuente.</p> : null}
          {report === "receivables-aging" ? <p className="mt-3 text-xs text-muted-foreground">La antigüedad se cuenta desde el inicio de la CxC. El saldo usa aplicaciones actuales de amortizaciones; el esquema no conserva saldos históricos al corte.</p> : null}
          {report === "receivables-statement" ? <p className="mt-3 text-xs text-muted-foreground">Los vencimientos son informativos; el saldo cambia por CxC y recibos activos con vínculo a receivable_id. Los anticipos no aplicados no reducen el saldo.</p> : null}
          {report === "receivables-receipts" ? <p className="mt-3 text-xs text-muted-foreground">Los anticipos se identifican como pagos ligados a una orden con CxC, pero sin receivable_id.</p> : null}
           {report === "receivables-by-client" ? <p className="mt-3 text-xs text-muted-foreground">Se presenta una fila por cliente y moneda para no sumar importes de monedas distintas.</p> : null}
          {report === "vehicle-history" ? <p className="mt-3 text-xs text-muted-foreground">Cada importe pertenece a su evento y no es un total; una compra o costo puede tener registros operativos, fiscales y contables separados. Los ajustes sin moneda persistida se muestran sin símbolo de moneda.</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}
